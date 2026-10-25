/**
 * @module
 * Session-scoped asset restrictions and unconfirmed drafts.
 *
 * Chat and the manual editor insert a draft. Only `confirmAssetPolicyDraft`
 * writes a policy, and only after the snapshot counter matches. The finance
 * engine is not imported here. The Next handler validates sale legs, then
 * calls these mutations.
 */
import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { authenticate } from "./auth";
import { collectByIndex, database, uniqueByIndex } from "./lib/db";
import { randomId } from "./lib/ids";
import { deny } from "./lib/outcome";
import { containsSecret } from "./lib/sanitize";
import { isoFromMs } from "./lib/time";
import { optStr, str, type Doc } from "./lib/values";
import { omitUndefined } from "./lib/values";
import { bumpSnapshot, invalidateCurrentPlans } from "./lifecycle";

const authArgs = {
  sessionId: v.string(),
  sessionToken: v.string(),
};

const rule = v.union(
  v.literal("never_sell"),
  v.literal("avoid_selling"),
  v.literal("approval_required"),
  v.literal("min_units_held"),
);

const proposal = v.object({
  scope: v.union(v.literal("all_accounts"), v.literal("account"), v.literal("holding")),
  accountId: v.optional(v.string()),
  holdingId: v.optional(v.string()),
  instrumentKey: v.string(),
  instrumentKind: v.union(
    v.literal("stock"),
    v.literal("etf"),
    v.literal("bond"),
    v.literal("crypto"),
  ),
  rule,
  minUnitsHeld: v.optional(v.string()),
  collateralDisposition: v.union(v.literal("exclude"), v.literal("separate_approval_required")),
  enabled: v.boolean(),
});

/**
 * Lists policies for the authenticated session. Soft-deleted rows are omitted.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @returns Policies and the current snapshot counter.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const listAssetPolicies = queryGeneric({
  args: authArgs,
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: auth.message };
    }
    const rows = await collectByIndex(database(ctx), "assetPolicies", "by_session", {
      sessionId: auth.session.sessionId,
    });
    return {
      ok: true as const,
      policies: rows.filter((row) => row.deletedAt === undefined).map(mapPolicy),
      snapshotVersion: auth.session.snapshotVersion,
    };
  },
});

/**
 * Reads one stored plan's actions so the gateway can re-check a sale.
 *
 * @param planId - Contract plan id.
 * @returns The actions array, or null when the plan is not in this session.
 * Side effects: none.
 */
export const readStoredPlan = queryGeneric({
  args: { ...authArgs, planId: v.string() },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: auth.message };
    }
    const plan = await uniqueByIndex(database(ctx), "plans", "by_session_and_plan", {
      sessionId: auth.session.sessionId,
      planId: args.planId,
    });
    if (plan === null) return { ok: true as const, actions: null };
    return { ok: true as const, actions: plan.actions ?? null };
  },
});

/**
 * Stores a draft. Does not bump the snapshot counter and does not write a policy.
 *
 * @returns The draft id. A stale counter returns `STALE_SNAPSHOT` and writes nothing.
 * Side effects on success: one draft row and one `asset_policy_proposed` audit event.
 */
export const createAssetPolicyDraft = mutationGeneric({
  args: {
    ...authArgs,
    expectedSnapshotVersion: v.number(),
    intent: v.union(v.literal("create"), v.literal("update"), v.literal("disable")),
    proposedPolicy: proposal,
    matchedHoldingIds: v.array(v.string()),
    exactUserText: v.string(),
    expiresAt: v.string(),
    targetPolicyId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (containsSecret(args.exactUserText) || containsSecret(args.proposedPolicy.instrumentKey)) {
      return deny("INVALID_INPUT", "The draft text is not allowed.");
    }
    if (auth.session.snapshotVersion !== args.expectedSnapshotVersion) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "asset_policy_proposed",
          allowed: false,
          reasonCode: "STALE_SNAPSHOT",
          evidenceRefs: [],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_SNAPSHOT", "Snapshot version is stale.", audit.auditEventId);
    }
    const draftId = randomId("dft");
    await database(ctx).insert(
      "assetPolicyDrafts",
      omitUndefined({
        sessionId: auth.session.sessionId,
        draftId,
        intent: args.intent,
        proposedPolicy: args.proposedPolicy,
        matchedHoldingIds: args.matchedHoldingIds,
        exactUserText: args.exactUserText,
        status: "awaiting_confirmation",
        basedOnSnapshotVersion: auth.session.snapshotVersion,
        expiresAt: args.expiresAt,
        createdAt: isoFromMs(nowMs),
        targetPolicyId: args.targetPolicyId,
      }),
    );
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "asset_policy_proposed",
        allowed: true,
        reasonCode: "POLICY_DRAFT_PROPOSED",
        evidenceRefs: [draftId],
        delta: {
          intent: args.intent,
          instrumentKey: args.proposedPolicy.instrumentKey,
          rule: args.proposedPolicy.rule,
        },
      },
      nowMs,
    );
    return {
      ok: true as const,
      draft: {
        id: draftId,
        sessionId: auth.session.sessionId,
        intent: args.intent,
        proposedPolicy: args.proposedPolicy,
        matchedHoldingIds: args.matchedHoldingIds,
        exactUserText: args.exactUserText,
        status: "awaiting_confirmation" as const,
        basedOnSnapshotVersion: auth.session.snapshotVersion,
        expiresAt: args.expiresAt,
        ...(args.targetPolicyId ? { targetPolicyId: args.targetPolicyId } : {}),
      },
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Confirms a draft. One draft produces one policy mutation.
 * A second confirm of the same draft returns the original result and does not
 * append another audit row.
 *
 * @returns The policy, the new snapshot counter, and invalidated plan ids.
 * Side effects on the first success: policy insert or patch, plan invalidation,
 * snapshot bump, draft marked confirmed, one audit event.
 */
export const confirmAssetPolicyDraft = mutationGeneric({
  args: { ...authArgs, draftId: v.string(), expectedSnapshotVersion: v.number() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    const db = database(ctx);
    const draft = await uniqueByIndex(db, "assetPolicyDrafts", "by_session_and_draft", {
      sessionId: auth.session.sessionId,
      draftId: args.draftId,
    });
    if (draft === null) return deny("FORBIDDEN", "That draft is not in this session.");
    if (str(draft, "status") === "confirmed") {
      const policyId = optStr(draft, "confirmedPolicyId");
      const auditEventId = optStr(draft, "confirmAuditEventId");
      const snapshotVersion = draft.confirmSnapshotVersion;
      if (!policyId || !auditEventId || typeof snapshotVersion !== "number") {
        return deny("INVALID_INPUT", "The confirmed draft has no stored result.");
      }
      const policy = await uniqueByIndex(db, "assetPolicies", "by_session_and_policy", {
        sessionId: auth.session.sessionId,
        policyId,
      });
      if (policy === null) return deny("INVALID_INPUT", "The confirmed policy is missing.");
      return {
        ok: true as const,
        policy: mapPolicy(policy),
        snapshotVersion,
        invalidatedPlanIds: (draft.confirmInvalidatedPlanIds as string[] | undefined) ?? [],
        auditEventId,
        idempotentReplay: true as const,
      };
    }
    if (str(draft, "status") !== "awaiting_confirmation") {
      return deny("INVALID_INPUT", "That draft is no longer awaiting confirmation.");
    }
    if (str(draft, "expiresAt") <= isoFromMs(nowMs)) {
      await db.patch(draft._id, { status: "expired" });
      return deny("INVALID_INPUT", "That draft has expired. Create it again.");
    }
    if (auth.session.snapshotVersion !== args.expectedSnapshotVersion) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "asset_policy_confirm_denied",
          allowed: false,
          reasonCode: "STALE_SNAPSHOT",
          evidenceRefs: [args.draftId],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_SNAPSHOT", "Snapshot version is stale.", audit.auditEventId);
    }
    const proposed = draft.proposedPolicy as Record<string, unknown>;
    const intent = str(draft, "intent");
    const timestamp = isoFromMs(nowMs);
    let policyDoc: Doc | null = null;
    if (intent === "create") {
      const policyId = randomId("pol");
      const row = policyRow(auth.session.sessionId, policyId, proposed, {
        createdAt: timestamp,
        confirmedAt: timestamp,
        updatedAt: timestamp,
        version: 1,
        sourceDraftId: args.draftId,
      });
      const inserted = await db.insert("assetPolicies", row);
      policyDoc = { ...row, _id: inserted, _creationTime: nowMs };
    } else {
      const targetId = optStr(draft, "targetPolicyId");
      if (!targetId) return deny("INVALID_INPUT", "An update draft needs a policy id.");
      const existing = await uniqueByIndex(db, "assetPolicies", "by_session_and_policy", {
        sessionId: auth.session.sessionId,
        policyId: targetId,
      });
      if (existing === null || existing.deletedAt !== undefined) {
        return deny("INVALID_INPUT", "That restriction is not active in this session.");
      }
      const version = numberField(existing.version) + 1;
      const patch = policyPatch(proposed, timestamp, version, args.draftId);
      await db.patch(existing._id, patch);
      policyDoc = { ...existing, ...patch };
    }
    if (policyDoc === null) return deny("INVALID_INPUT", "The policy was not written.");
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, auth.session.sessionId);
    const snapshotVersion = await bumpSnapshot(ctx, auth.session, "asset_policy_confirmed", nowMs);
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "asset_policy_confirmed",
        allowed: true,
        reasonCode: "POLICY_CONFIRMED",
        evidenceRefs: [str(policyDoc, "policyId"), args.draftId],
        delta: {
          instrumentKey: str(policyDoc, "instrumentKey"),
          rule: str(policyDoc, "rule"),
          invalidatedPlanIds,
        },
      },
      nowMs,
    );
    await db.patch(draft._id, {
      status: "confirmed",
      confirmedPolicyId: str(policyDoc, "policyId"),
      confirmAuditEventId: audit.auditEventId,
      confirmSnapshotVersion: snapshotVersion,
      confirmInvalidatedPlanIds: invalidatedPlanIds,
    });
    return {
      ok: true as const,
      policy: mapPolicy(policyDoc),
      snapshotVersion,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
      idempotentReplay: false as const,
    };
  },
});

/**
 * Patches a narrow set of fields. A less restrictive change requires
 * `confirmRelaxation`. The snapshot counter must match.
 *
 * @returns The updated policy and the new counter.
 * Side effects on success: policy patch, plan invalidation, snapshot bump, audit.
 */
export const patchAssetPolicy = mutationGeneric({
  args: {
    ...authArgs,
    policyId: v.string(),
    expectedSnapshotVersion: v.number(),
    confirmRelaxation: v.boolean(),
    enabled: v.optional(v.boolean()),
    rule: v.optional(rule),
    minUnitsHeld: v.optional(v.union(v.string(), v.null())),
    collateralDisposition: v.optional(
      v.union(v.literal("exclude"), v.literal("separate_approval_required")),
    ),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (auth.session.snapshotVersion !== args.expectedSnapshotVersion) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "asset_policy_patch_denied",
          allowed: false,
          reasonCode: "STALE_SNAPSHOT",
          evidenceRefs: [args.policyId],
        },
        nowMs,
      );
      return deny("STALE_SNAPSHOT", "Snapshot version is stale.", audit.auditEventId);
    }
    const db = database(ctx);
    const existing = await uniqueByIndex(db, "assetPolicies", "by_session_and_policy", {
      sessionId: auth.session.sessionId,
      policyId: args.policyId,
    });
    if (existing === null || existing.deletedAt !== undefined) {
      return deny("FORBIDDEN", "That restriction is not in this session.");
    }
    const nextRule = args.rule ?? str(existing, "rule");
    const nextEnabled = args.enabled ?? existing.enabled === true;
    const nextCollateral = args.collateralDisposition ?? str(existing, "collateralDisposition");
    const nextMin =
      args.minUnitsHeld === undefined
        ? optStr(existing, "minUnitsHeld")
        : (args.minUnitsHeld ?? undefined);
    if (
      isRelaxation(existing, nextRule, nextEnabled, nextCollateral, nextMin) &&
      !args.confirmRelaxation
    ) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "user",
          eventType: "asset_policy_patch_denied",
          allowed: false,
          reasonCode: "POLICY_CONFIRMATION_REQUIRED",
          evidenceRefs: [args.policyId],
        },
        nowMs,
      );
      return deny(
        "POLICY_CONFIRMATION_REQUIRED",
        "Loosening a restriction needs an explicit confirmation.",
        audit.auditEventId,
      );
    }
    if (nextRule === "min_units_held" && (nextMin === undefined || nextMin === "0")) {
      return deny("INVALID_INPUT", "min_units_held requires a minimum above zero.");
    }
    const version = numberField(existing.version) + 1;
    const patch = omitUndefined({
      rule: nextRule,
      enabled: nextEnabled,
      collateralDisposition: nextCollateral,
      minUnitsHeld: nextRule === "min_units_held" ? nextMin : undefined,
      version,
      updatedAt: isoFromMs(nowMs),
    });
    if (nextRule !== "min_units_held") {
      patch.minUnitsHeld = undefined;
    }
    await db.patch(existing._id, {
      ...patch,
      ...(nextRule === "min_units_held" ? { minUnitsHeld: nextMin } : { minUnitsHeld: undefined }),
    });
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, auth.session.sessionId);
    const snapshotVersion = await bumpSnapshot(ctx, auth.session, "asset_policy_patched", nowMs);
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "asset_policy_patched",
        allowed: true,
        reasonCode: "POLICY_PATCHED",
        evidenceRefs: [args.policyId],
        delta: { rule: nextRule, enabled: nextEnabled, invalidatedPlanIds },
      },
      nowMs,
    );
    const policy = mapPolicy({
      ...existing,
      ...patch,
      minUnitsHeld: nextRule === "min_units_held" ? nextMin : undefined,
    });
    return {
      ok: true as const,
      policy,
      snapshotVersion,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
      idempotentReplay: false as const,
    };
  },
});

/**
 * Soft-deletes a policy. `confirmRemoval` must be true. The row stays.
 *
 * @returns The disabled policy and the new snapshot counter.
 * Side effects on success: `enabled` false, `deletedAt` set, plans invalidated, audit.
 */
export const deleteAssetPolicy = mutationGeneric({
  args: {
    ...authArgs,
    policyId: v.string(),
    expectedSnapshotVersion: v.number(),
    confirmRemoval: v.boolean(),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    const db = database(ctx);
    const existing = await uniqueByIndex(db, "assetPolicies", "by_session_and_policy", {
      sessionId: auth.session.sessionId,
      policyId: args.policyId,
    });
    if (existing === null) return deny("FORBIDDEN", "That restriction is not in this session.");
    if (existing.deletedAt !== undefined) {
      const auditEventId = optStr(existing, "sourceDraftId") ?? args.policyId;
      return {
        ok: true as const,
        policy: mapPolicy(existing),
        snapshotVersion: auth.session.snapshotVersion,
        invalidatedPlanIds: [] as string[],
        auditEventId,
        idempotentReplay: true as const,
      };
    }
    if (!args.confirmRemoval) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "user",
          eventType: "asset_policy_delete_denied",
          allowed: false,
          reasonCode: "POLICY_CONFIRMATION_REQUIRED",
          evidenceRefs: [args.policyId],
        },
        nowMs,
      );
      return deny(
        "POLICY_CONFIRMATION_REQUIRED",
        "Removing a restriction needs an explicit confirmation.",
        audit.auditEventId,
      );
    }
    if (auth.session.snapshotVersion !== args.expectedSnapshotVersion) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "asset_policy_delete_denied",
          allowed: false,
          reasonCode: "STALE_SNAPSHOT",
          evidenceRefs: [args.policyId],
        },
        nowMs,
      );
      return deny("STALE_SNAPSHOT", "Snapshot version is stale.", audit.auditEventId);
    }
    const timestamp = isoFromMs(nowMs);
    const version = numberField(existing.version) + 1;
    await db.patch(existing._id, {
      enabled: false,
      deletedAt: timestamp,
      updatedAt: timestamp,
      version,
    });
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, auth.session.sessionId);
    const snapshotVersion = await bumpSnapshot(ctx, auth.session, "asset_policy_removed", nowMs);
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "asset_policy_removed",
        allowed: true,
        reasonCode: "POLICY_REMOVED",
        evidenceRefs: [args.policyId],
        delta: { invalidatedPlanIds },
      },
      nowMs,
    );
    return {
      ok: true as const,
      policy: mapPolicy({
        ...existing,
        enabled: false,
        deletedAt: timestamp,
        updatedAt: timestamp,
        version,
      }),
      snapshotVersion,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
      idempotentReplay: false as const,
    };
  },
});

/**
 * Records a denied sale without moving a work item.
 *
 * @returns The audit id.
 * Side effects: one audit row with `allowed: false`.
 */
export const recordSaleDenial = mutationGeneric({
  args: {
    ...authArgs,
    reasonCode: v.string(),
    evidenceRefs: v.array(v.string()),
    workItemId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (containsSecret(args.reasonCode)) return deny("INVALID_INPUT", "The denial is not allowed.");
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "gateway",
        eventType: "asset_policy_sale_denied",
        allowed: false,
        reasonCode: args.reasonCode,
        evidenceRefs: args.evidenceRefs,
        workItemId: args.workItemId,
      },
      nowMs,
    );
    return { ok: true as const, auditEventId: audit.auditEventId };
  },
});

/**
 * Maps stored policy rows for the workspace read.
 *
 * @param rows - `assetPolicies` documents.
 * @returns Contract-shaped policies, soft-deleted rows omitted.
 * Side effects: none.
 */
export function mapAssetPolicyRows(rows: readonly Doc[]): Record<string, unknown>[] {
  return rows.filter((row) => row.deletedAt === undefined).map(mapPolicy);
}

function mapPolicy(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "policyId"),
    sessionId: str(doc, "sessionId"),
    scope: str(doc, "scope"),
    accountId: optStr(doc, "accountId"),
    holdingId: optStr(doc, "holdingId"),
    instrumentKey: str(doc, "instrumentKey"),
    instrumentKind: str(doc, "instrumentKind"),
    rule: str(doc, "rule"),
    minUnitsHeld: str(doc, "rule") === "min_units_held" ? optStr(doc, "minUnitsHeld") : undefined,
    collateralDisposition: str(doc, "collateralDisposition"),
    enabled: doc.enabled === true,
    createdBy: "user" as const,
    confirmedAt: str(doc, "confirmedAt"),
    createdAt: str(doc, "createdAt"),
    updatedAt: str(doc, "updatedAt"),
    version: numberField(doc.version),
    sourceDraftId: optStr(doc, "sourceDraftId"),
    deletedAt: optStr(doc, "deletedAt"),
  });
}

function policyRow(
  sessionId: string,
  policyId: string,
  proposed: Record<string, unknown>,
  stamps: {
    createdAt: string;
    confirmedAt: string;
    updatedAt: string;
    version: number;
    sourceDraftId: string;
  },
): Record<string, unknown> {
  return omitUndefined({
    sessionId,
    policyId,
    scope: proposed.scope,
    accountId: proposed.accountId,
    holdingId: proposed.holdingId,
    instrumentKey: proposed.instrumentKey,
    instrumentKind: proposed.instrumentKind,
    rule: proposed.rule,
    minUnitsHeld: proposed.minUnitsHeld,
    collateralDisposition: proposed.collateralDisposition,
    enabled: proposed.enabled !== false,
    createdBy: "user",
    ...stamps,
  });
}

function policyPatch(
  proposed: Record<string, unknown>,
  updatedAt: string,
  version: number,
  sourceDraftId: string,
): Record<string, unknown> {
  return omitUndefined({
    scope: proposed.scope,
    accountId: proposed.accountId,
    holdingId: proposed.holdingId,
    instrumentKey: proposed.instrumentKey,
    instrumentKind: proposed.instrumentKind,
    rule: proposed.rule,
    minUnitsHeld: proposed.minUnitsHeld,
    collateralDisposition: proposed.collateralDisposition,
    enabled: proposed.enabled !== false,
    updatedAt,
    version,
    sourceDraftId,
  });
}

function isRelaxation(
  existing: Doc,
  nextRule: string,
  nextEnabled: boolean,
  nextCollateral: string,
  nextMin: string | undefined,
): boolean {
  if (existing.enabled === true && !nextEnabled) return true;
  if (ruleRank(nextRule) < ruleRank(str(existing, "rule"))) return true;
  if (str(existing, "collateralDisposition") === "exclude" && nextCollateral !== "exclude") {
    return true;
  }
  const previous = optStr(existing, "minUnitsHeld");
  if (previous && nextMin && decimalLess(nextMin, previous)) return true;
  return false;
}

function ruleRank(value: string): number {
  if (value === "never_sell") return 4;
  if (value === "min_units_held") return 3;
  if (value === "approval_required") return 2;
  if (value === "avoid_selling") return 1;
  return 0;
}

function decimalLess(left: string, right: string): boolean {
  const [lw = "0", lf = ""] = left.split(".");
  const [rw = "0", rf = ""] = right.split(".");
  const leftWhole = BigInt(lw);
  const rightWhole = BigInt(rw);
  if (leftWhole !== rightWhole) return leftWhole < rightWhole;
  const scale = Math.max(lf.length, rf.length);
  const leftFrac = BigInt((lf + "0".repeat(scale)).slice(0, scale) || "0");
  const rightFrac = BigInt((rf + "0".repeat(scale)).slice(0, scale) || "0");
  return leftFrac < rightFrac;
}

function numberField(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error("Expected an integer field.");
  }
  return value;
}
