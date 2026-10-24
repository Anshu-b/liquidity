/**
 * @module
 * Stores and invalidates funding plans.
 * The Next handler runs the finance engine, then calls these mutations.
 * A stale `expectedSnapshotVersion` does not insert a plan and does not change balances.
 * `status: "executed"` is rejected. Execution is a work-item transition.
 */

import { mutationGeneric } from "convex/server";
import { v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { collectByIndex, database, uniqueByIndex } from "./lib/db";
import { planCentsAreIntegers } from "./lib/money";
import { deny } from "./lib/outcome";
import { str } from "./lib/values";
import { bumpSnapshot, invalidateCurrentPlans } from "./lifecycle";
import { storedPlan } from "./validators";

const authArgs = {
  sessionId: v.string(),
  sessionToken: v.string(),
  expectedSnapshotVersion: v.number(),
};

/**
 * Stores the selected plan and any alternate candidates for the current snapshot.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret checked against `secretHash`.
 * @param expectedSnapshotVersion - Must equal the stored counter. Not incremented on success.
 * @param plan - Selected plan. Cent fields are integers. `executed` is refused.
 * @param candidates - Other plans from the same run. Stored with `selected: false`.
 * @returns The stored plan id and the unchanged snapshot counter, or a denial with an audit id.
 * A stale counter does not insert. Duplicate plan ids are refused.
 * Side effects on success: inserts plan rows, clears `selected` on other plans at this snapshot, appends an audit event.
 */
export const storeFundingPlan = mutationGeneric({
  args: {
    ...authArgs,
    plan: storedPlan,
    candidates: v.optional(v.array(storedPlan)),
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
          eventType: "plan_store_denied",
          allowed: false,
          reasonCode: "STALE_VERSION",
          evidenceRefs: [args.plan.planId],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_VERSION", "Snapshot version is stale.", audit.auditEventId);
    }
    const plans = [args.plan, ...(args.candidates ?? [])];
    if (plans.some((plan) => plan.personaId !== auth.session.personaId)) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "plan_store_denied",
          allowed: false,
          reasonCode: "PERSONA_MISMATCH",
          evidenceRefs: [],
        },
        nowMs,
      );
      return deny("FORBIDDEN", "Plan persona does not match this session.", audit.auditEventId);
    }
    if (plans.some((plan) => plan.status === "executed")) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "plan_store_denied",
          allowed: false,
          reasonCode: "EXECUTED_NOT_STORABLE",
          evidenceRefs: [args.plan.planId],
        },
        nowMs,
      );
      return deny("FORBIDDEN", "A stored plan cannot be marked executed.", audit.auditEventId);
    }
    if (plans.some((plan) => !planCentsAreIntegers(plan))) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "plan_store_denied",
          allowed: false,
          reasonCode: "NON_INTEGER_CENTS",
          evidenceRefs: [args.plan.planId],
        },
        nowMs,
      );
      return deny("INVALID_INPUT", "Plan amounts must be integer cents.", audit.auditEventId);
    }
    const ids = plans.map((plan) => plan.planId);
    if (new Set(ids).size !== ids.length) {
      return deny("INVALID_INPUT", "Plan ids in one store must be unique.");
    }
    const db = database(ctx);
    const existing = await collectByIndex(db, "plans", "by_session_and_version", {
      sessionId: auth.session.sessionId,
    });
    if (existing.some((row) => ids.includes(str(row, "planId")))) {
      return deny("INVALID_INPUT", "A plan with that id is already stored in this session.");
    }
    for (const row of existing) {
      if (row.selected === true && row.snapshotVersion === auth.session.snapshotVersion) {
        await db.patch(row._id, { selected: false });
      }
    }
    for (const plan of plans) {
      const selected = plan.planId === args.plan.planId;
      await db.insert("plans", {
        sessionId: auth.session.sessionId,
        personaId: auth.session.personaId,
        planId: plan.planId,
        version: plan.version,
        asOfDate: plan.asOfDate,
        obligationIds: plan.obligationIds,
        actions: plan.actions,
        status: plan.status,
        estimatedCostCents: plan.estimatedCostCents,
        costBreakdown: plan.costBreakdown,
        riskFlags: plan.riskFlags,
        explanationFacts: plan.explanationFacts,
        assumptionIds: plan.assumptionIds,
        forecastHash: plan.forecastHash,
        forecast: plan.forecast,
        createdAt: plan.createdAt,
        contractSchemaVersion: plan.contractSchemaVersion,
        invalidated: false,
        snapshotVersion: auth.session.snapshotVersion,
        selected,
      });
    }
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "system",
        eventType: "plan_stored",
        allowed: true,
        reasonCode: "PLAN_STORED",
        evidenceRefs: [args.plan.forecastHash, args.plan.planId],
        delta: { planId: args.plan.planId, candidateCount: plans.length - 1 },
      },
      nowMs,
    );
    return {
      ok: true as const,
      planId: args.plan.planId,
      snapshotVersion: auth.session.snapshotVersion,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Invalidates current plans and bumps the snapshot counter.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param expectedSnapshotVersion - Must match. On mismatch, plans stay valid and balances stay put.
 * @param forecastHash - Optional hash to record on the history row.
 * @returns The new counter and the plan ids that were invalidated.
 * Side effects on success: patches plans (`invalidated`, not deleted), inserts snapshot history, appends an audit event.
 */
export const invalidatePlans = mutationGeneric({
  args: {
    ...authArgs,
    forecastHash: v.optional(v.string()),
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
          eventType: "plans_invalidated",
          allowed: false,
          reasonCode: "STALE_VERSION",
          evidenceRefs: [],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_VERSION", "Snapshot version is stale.", audit.auditEventId);
    }
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, auth.session.sessionId);
    const snapshotVersion = await bumpSnapshot(
      ctx,
      auth.session,
      "plans_invalidated",
      nowMs,
      args.forecastHash,
    );
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "system",
        eventType: "plans_invalidated",
        allowed: true,
        reasonCode: "PLANS_INVALIDATED",
        evidenceRefs: invalidatedPlanIds,
        delta: { snapshotVersion },
      },
      nowMs,
    );
    return {
      ok: true as const,
      snapshotVersion,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Loads one plan in the caller's session. Used by replan to prove the plan exists.
 * Not a public query. The workspace query is the reactive read.
 *
 * @param ctx - Mutation context.
 * @param sessionId - Owning session.
 * @param planId - Contract plan id.
 * @returns The row, or null.
 * Side effects: reads `plans`.
 */
export async function findPlan(ctx: { db: unknown }, sessionId: string, planId: string) {
  return uniqueByIndex(database(ctx), "plans", "by_session_and_plan", { sessionId, planId });
}
