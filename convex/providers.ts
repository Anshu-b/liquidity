/**
 * @module
 * Provider-run records for Claude, CREAO, and Nessie.
 * These mutations store the id and status. They do not perform the HTTP call.
 * `completed` is accepted only with an external reference or `EMPTY_BODY`.
 */

import { mutationGeneric, queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { authenticate } from "./auth";
import { appendAudit, mutationAuth } from "./auditWrite";
import { database, uniqueByIndex } from "./lib/db";
import { randomId } from "./lib/ids";
import { deny } from "./lib/outcome";
import { decideProviderFinish, type RunStatus } from "./lib/providerRun";
import { containsSecret } from "./lib/sanitize";
import { isoFromMs } from "./lib/time";
import { optStr, str, type Doc } from "./lib/values";
import { providerName, providerRunStatus } from "./validators";

/**
 * Records a provider attempt as `pending`.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param provider - `claude`, `creao`, `nessie`, or another schema provider name.
 * @param operation - Short name of the call, such as `explain` or `transfer`. Not a URL with a key.
 * @param requestId - Our id for this attempt.
 * @returns The new provider run id and status `pending`.
 * A secret-shaped operation or request id is refused and nothing is stored.
 * Side effects on success: one `providerRuns` row and one audit event.
 */
export const startProviderRun = mutationGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    provider: providerName,
    operation: v.string(),
    requestId: v.string(),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (
      args.operation.length < 1 ||
      args.operation.length > 80 ||
      args.requestId.length < 1 ||
      args.requestId.length > 200 ||
      containsSecret(args.operation) ||
      containsSecret(args.requestId)
    ) {
      return deny("INVALID_INPUT", "Provider operation or request id is not allowed.");
    }
    const providerRunId = randomId("run");
    await database(ctx).insert("providerRuns", {
      sessionId: auth.session.sessionId,
      providerRunId,
      provider: args.provider,
      operation: args.operation,
      requestId: args.requestId,
      status: "pending",
      startedAt: isoFromMs(nowMs),
    });
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "gateway",
        eventType: "provider_run_started",
        allowed: true,
        reasonCode: "PROVIDER_RUN_STARTED",
        providerRunId,
        evidenceRefs: [args.requestId],
        delta: { provider: args.provider, operation: args.operation },
      },
      nowMs,
    );
    return {
      ok: true as const,
      providerRunId,
      status: "pending" as const,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Finishes a pending run. Does not retry a transfer and does not store a response body.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param providerRunId - Run returned by `startProviderRun`.
 * @param status - `completed`, `failed`, or `timed_out`. `pending` is refused.
 * @param externalReference - Provider's id, when one was returned. Required for `completed` unless `errorCode` is `EMPTY_BODY`.
 * @param errorCode - Stable token. Required for `failed` and `timed_out`.
 * @returns The finished status, or a denial. An identical second finish returns `idempotentReplay` and writes nothing.
 * Side effects on a new finish: patches the run and appends an audit event.
 */
export const finishProviderRun = mutationGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    providerRunId: v.string(),
    status: providerRunStatus,
    externalReference: v.optional(v.string()),
    errorCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (
      (args.externalReference !== undefined && containsSecret(args.externalReference)) ||
      (args.errorCode !== undefined && containsSecret(args.errorCode))
    ) {
      return deny("INVALID_INPUT", "Provider reference is not allowed.");
    }
    const db = database(ctx);
    const run = await uniqueByIndex(db, "providerRuns", "by_session_and_run", {
      sessionId: auth.session.sessionId,
      providerRunId: args.providerRunId,
    });
    if (run === null) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "gateway",
          eventType: "provider_run_denied",
          allowed: false,
          reasonCode: "PROVIDER_RUN_NOT_FOUND",
          evidenceRefs: [],
        },
        nowMs,
      );
      return deny("INVALID_INPUT", "Provider run is not in this session.", audit.auditEventId);
    }
    const decision = decideProviderFinish({
      currentStatus: str(run, "status") as RunStatus,
      nextStatus: args.status,
      externalReference: args.externalReference,
      errorCode: args.errorCode,
      storedExternalReference: optStr(run, "externalReference"),
      storedErrorCode: optStr(run, "errorCode"),
    });
    if (decision.kind === "replay") {
      return {
        ok: true as const,
        providerRunId: args.providerRunId,
        status: args.status,
        idempotentReplay: true as const,
      };
    }
    if (decision.kind === "deny") {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "gateway",
          eventType: "provider_run_denied",
          allowed: false,
          reasonCode: decision.reasonCode,
          providerRunId: args.providerRunId,
          evidenceRefs: [],
        },
        nowMs,
      );
      return deny("INVALID_INPUT", decision.message, audit.auditEventId);
    }
    const finishedAt = isoFromMs(nowMs);
    await db.patch(run._id, {
      status: args.status,
      finishedAt,
      ...(args.externalReference === undefined
        ? {}
        : { externalReference: args.externalReference }),
      ...(args.errorCode === undefined ? {} : { errorCode: args.errorCode }),
    });
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "gateway",
        eventType: "provider_run_finished",
        allowed: true,
        reasonCode: "PROVIDER_RUN_FINISHED",
        providerRunId: args.providerRunId,
        evidenceRefs: args.externalReference === undefined ? [] : [args.externalReference],
        delta: { status: args.status },
      },
      nowMs,
    );
    return {
      ok: true as const,
      providerRunId: args.providerRunId,
      status: args.status,
      idempotentReplay: false as const,
      auditEventId: audit.auditEventId,
    };
  },
});

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

const recoveryStatus = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("timed_out"),
);

/**
 * Stores the parsed recovery fields for a later read.
 *
 * A row that is already `completed` with `provenance: "live"` is left as it is.
 * The raw CREAO body and `result.text` are not arguments and are not stored.
 *
 * @param recoveryRunId - Id returned to the browser.
 * @param providerRunId - Row from `startProviderRun`.
 * @param status - Poll status. `completed` with `provenance: "live"` is the cached proposal.
 * @returns `kept: true` when an existing live completion was not overwritten.
 *   A secret or an email is refused and nothing is written.
 * Side effects on a new write: inserts or patches one `recoveryResults` row.
 */
export const saveRecoveryResult = mutationGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    recoveryRunId: v.string(),
    providerRunId: v.string(),
    status: recoveryStatus,
    provenance: v.union(v.literal("live"), v.literal("fixture")),
    externalReference: v.optional(v.string()),
    analysis: v.optional(v.string()),
    evidenceRefs: v.array(v.string()),
    failureCause: v.optional(v.string()),
    comparison: v.optional(v.string()),
    proposal: v.optional(v.string()),
    evidence: v.optional(v.array(v.string())),
    nextQuestion: v.optional(v.string()),
    proposedCandidateId: v.optional(v.string()),
    recommendedCandidateId: v.optional(v.string()),
    recommendationSource: v.optional(v.union(v.literal("engine"), v.literal("creao"))),
    warnings: v.optional(v.array(v.string())),
    fallbackReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (!fitsRecoveryId(args.recoveryRunId) || !fitsRecoveryId(args.providerRunId)) {
      return deny("INVALID_INPUT", "Recovery id is not allowed.");
    }
    if (recoveryTextUnsafe(args)) {
      return deny("INVALID_INPUT", "Recovery text is not allowed.");
    }
    if (recommendationRejected(args)) {
      return deny("INVALID_INPUT", "Recovery recommendation does not match.");
    }
    const db = database(ctx);
    const existing = await uniqueByIndex(db, "recoveryResults", "by_session_and_recovery", {
      sessionId: auth.session.sessionId,
      recoveryRunId: args.recoveryRunId,
    });
    if (
      existing &&
      str(existing, "provenance") === "live" &&
      str(existing, "status") === "completed"
    ) {
      return { ok: true as const, kept: true as const };
    }
    const row = {
      sessionId: auth.session.sessionId,
      recoveryRunId: args.recoveryRunId,
      providerRunId: args.providerRunId,
      status: args.status,
      provenance: args.provenance,
      evidenceRefs: args.evidenceRefs,
      updatedAt: isoFromMs(nowMs),
      ...(args.externalReference === undefined
        ? {}
        : { externalReference: args.externalReference }),
      ...(args.analysis === undefined ? {} : { analysis: args.analysis }),
      ...(args.failureCause === undefined ? {} : { failureCause: args.failureCause }),
      ...(args.comparison === undefined ? {} : { comparison: args.comparison }),
      ...(args.proposal === undefined ? {} : { proposal: args.proposal }),
      ...(args.evidence === undefined ? {} : { evidence: args.evidence }),
      ...(args.nextQuestion === undefined ? {} : { nextQuestion: args.nextQuestion }),
      ...(args.proposedCandidateId === undefined
        ? {}
        : { proposedCandidateId: args.proposedCandidateId }),
      ...(args.recommendedCandidateId === undefined
        ? {}
        : { recommendedCandidateId: args.recommendedCandidateId }),
      ...(args.recommendationSource === undefined
        ? {}
        : { recommendationSource: args.recommendationSource }),
      ...(args.warnings === undefined ? {} : { warnings: args.warnings }),
      ...(args.fallbackReason === undefined ? {} : { fallbackReason: args.fallbackReason }),
    };
    if (existing) await db.patch(existing._id, row);
    else await db.insert("recoveryResults", row);
    return { ok: true as const, kept: false as const };
  },
});

/**
 * Reads the parsed recovery stored for this session.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param recoveryRunId - Id returned by `POST /api/recovery`.
 * @returns The stored fields, or `result: null` when this session has no row.
 *   Does not call CREAO. `result.text` is not present.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const readRecoveryResult = queryGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    recoveryRunId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    const row = await uniqueByIndex(database(ctx), "recoveryResults", "by_session_and_recovery", {
      sessionId: auth.session.sessionId,
      recoveryRunId: args.recoveryRunId,
    });
    if (row === null) return { ok: true as const, result: null };
    return { ok: true as const, result: mapRecovery(row) };
  },
});

function fitsRecoveryId(value: string): boolean {
  return value.length >= 1 && value.length <= 81 && !containsSecret(value);
}

function recoveryTextUnsafe(args: {
  externalReference?: string;
  analysis?: string;
  evidenceRefs: string[];
  failureCause?: string;
  comparison?: string;
  proposal?: string;
  evidence?: string[];
  nextQuestion?: string;
  proposedCandidateId?: string;
  recommendedCandidateId?: string;
  warnings?: string[];
  fallbackReason?: string;
}): boolean {
  const strings = [
    args.externalReference,
    args.analysis,
    args.failureCause,
    args.comparison,
    args.proposal,
    args.nextQuestion,
    args.proposedCandidateId,
    args.recommendedCandidateId,
    args.fallbackReason,
    ...args.evidenceRefs,
    ...(args.evidence ?? []),
    ...(args.warnings ?? []),
  ];
  if (strings.some((item) => item !== undefined && (item.length > 2_000 || unsafeText(item)))) {
    return true;
  }
  if ((args.evidence?.length ?? 0) > 16 || (args.warnings?.length ?? 0) > 8) return true;
  if (args.evidenceRefs.length > 16) return true;
  return false;
}

/**
 * @param args - Recommendation fields on the write.
 * @returns True when the source and id disagree, or when an engine id is also CREAO's id.
 * Side effects: none.
 */
function recommendationRejected(args: {
  proposedCandidateId?: string;
  recommendedCandidateId?: string;
  recommendationSource?: "engine" | "creao";
}): boolean {
  const source = args.recommendationSource;
  const recommended = args.recommendedCandidateId;
  if ((source === undefined) !== (recommended === undefined)) return true;
  if (source === "creao" && recommended !== args.proposedCandidateId) return true;
  if (source === "engine" && args.proposedCandidateId !== undefined) return true;
  return false;
}

function unsafeText(value: string): boolean {
  return containsSecret(value) || EMAIL.test(value);
}

function mapRecovery(row: Doc): {
  recoveryRunId: string;
  providerRunId: string;
  status: "pending" | "running" | "completed" | "failed" | "timed_out";
  provenance: "live" | "fixture";
  externalReference?: string;
  analysis?: string;
  evidenceRefs: string[];
  failureCause?: string;
  comparison?: string;
  proposal?: string;
  evidence?: string[];
  nextQuestion?: string;
  proposedCandidateId?: string;
  recommendedCandidateId?: string;
  recommendationSource?: "engine" | "creao";
  warnings?: string[];
  fallbackReason?: string;
} {
  const evidenceRefs = Array.isArray(row.evidenceRefs)
    ? row.evidenceRefs.filter((item) => typeof item === "string")
    : [];
  const evidence = stringList(row.evidence);
  const warnings = stringList(row.warnings);
  return {
    recoveryRunId: str(row, "recoveryRunId"),
    providerRunId: str(row, "providerRunId"),
    status: str(row, "status") as "pending" | "running" | "completed" | "failed" | "timed_out",
    provenance: str(row, "provenance") as "live" | "fixture",
    evidenceRefs,
    ...(optStr(row, "externalReference") === undefined
      ? {}
      : { externalReference: optStr(row, "externalReference") }),
    ...(optStr(row, "analysis") === undefined ? {} : { analysis: optStr(row, "analysis") }),
    ...(optStr(row, "failureCause") === undefined
      ? {}
      : { failureCause: optStr(row, "failureCause") }),
    ...(optStr(row, "comparison") === undefined ? {} : { comparison: optStr(row, "comparison") }),
    ...(optStr(row, "proposal") === undefined ? {} : { proposal: optStr(row, "proposal") }),
    ...(evidence === undefined ? {} : { evidence }),
    ...(optStr(row, "nextQuestion") === undefined
      ? {}
      : { nextQuestion: optStr(row, "nextQuestion") }),
    ...(optStr(row, "proposedCandidateId") === undefined
      ? {}
      : { proposedCandidateId: optStr(row, "proposedCandidateId") }),
    ...(optStr(row, "recommendedCandidateId") === undefined
      ? {}
      : { recommendedCandidateId: optStr(row, "recommendedCandidateId") }),
    ...(row.recommendationSource === "engine" || row.recommendationSource === "creao"
      ? { recommendationSource: row.recommendationSource }
      : {}),
    ...(warnings === undefined ? {} : { warnings }),
    ...(optStr(row, "fallbackReason") === undefined
      ? {}
      : { fallbackReason: optStr(row, "fallbackReason") }),
  };
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((item) => typeof item === "string");
  return items.length > 0 ? items : undefined;
}
