/**
 * @module
 * Provider-run records for Claude, CREAO, and Nessie.
 * These mutations store the id and status. They do not perform the HTTP call.
 * `completed` is accepted only with an external reference or `EMPTY_BODY`.
 */

import { mutationGeneric } from "convex/server";
import { v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { database, uniqueByIndex } from "./lib/db";
import { randomId } from "./lib/ids";
import { deny } from "./lib/outcome";
import { decideProviderFinish, type RunStatus } from "./lib/providerRun";
import { containsSecret } from "./lib/sanitize";
import { isoFromMs } from "./lib/time";
import { optStr, str } from "./lib/values";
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
