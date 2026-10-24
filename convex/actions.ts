/**
 * @module
 * Work items and their state machine.
 *
 * `decideWorkTransition` calls `nextWorkState`, which reads `LEGAL_WORK_TRANSITIONS`.
 * Allowed and denied commands both append an audit event in this mutation.
 * A denied command does not patch the work item. Returning the denial, instead
 * of throwing, is what lets that audit row commit.
 */

import { mutationGeneric } from "convex/server";
import { v } from "convex/values";
import type { WorkCommand, WorkState } from "../lib/contracts/enums";
import { WORK_COMMANDS, WORK_STATES } from "../lib/contracts/enums";
import { appendAudit, mutationAuth } from "./auditWrite";
import { collectByIndex, database, uniqueByIndex } from "./lib/db";
import { deny } from "./lib/outcome";
import { containsSecret } from "./lib/sanitize";
import { decideWorkTransition } from "./lib/transitionGuard";
import { isoFromMs } from "./lib/time";
import { optStr, str } from "./lib/values";
import { randomId } from "./lib/ids";
import { actorName, workCommand } from "./validators";

const authArgs = {
  sessionId: v.string(),
  sessionToken: v.string(),
  expectedSnapshotVersion: v.number(),
};

/**
 * Inserts a work item in `NEW` at the current snapshot.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param expectedSnapshotVersion - Must match the stored counter.
 * @param title - Short label stored on the item.
 * @param obligationIds - Obligations this item funds.
 * @param planId - Optional plan in this session. Ignored as a scope. Checked for ownership.
 * @returns The new work item id and state `NEW`, or a denial.
 * A stale version does not insert. Side effects on success: one work item and one audit event.
 */
export const createWorkItem = mutationGeneric({
  args: {
    ...authArgs,
    title: v.string(),
    obligationIds: v.array(v.string()),
    planId: v.optional(v.string()),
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
          eventType: "work_item_created",
          allowed: false,
          reasonCode: "STALE_VERSION",
          evidenceRefs: [],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_VERSION", "Snapshot version is stale.", audit.auditEventId);
    }
    if (args.title.length < 1 || args.title.length > 200 || containsSecret(args.title)) {
      return deny("INVALID_INPUT", "Work item title is empty, too long, or not allowed.");
    }
    if (args.planId !== undefined) {
      const plan = await uniqueByIndex(database(ctx), "plans", "by_session_and_plan", {
        sessionId: auth.session.sessionId,
        planId: args.planId,
      });
      if (plan === null) return deny("INVALID_INPUT", "Plan is not in this session.");
    }
    const workItemId = randomId("wrk");
    const timestamp = isoFromMs(nowMs);
    await database(ctx).insert("workItems", {
      sessionId: auth.session.sessionId,
      personaId: auth.session.personaId,
      workItemId,
      ...(args.planId === undefined ? {} : { planId: args.planId }),
      obligationIds: args.obligationIds,
      state: "NEW",
      snapshotVersion: auth.session.snapshotVersion,
      title: args.title,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "system",
        eventType: "work_item_created",
        allowed: true,
        reasonCode: "WORK_ITEM_CREATED",
        workItemId,
        evidenceRefs: args.planId === undefined ? [] : [args.planId],
      },
      nowMs,
    );
    return {
      ok: true as const,
      workItemId,
      state: "NEW" as const,
      snapshotVersion: auth.session.snapshotVersion,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Moves a work item along `LEGAL_WORK_TRANSITIONS`, or records a denial.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param workItemId - Contract id. A miss in this session is a denial, not a look at other sessions.
 * @param command - Requested edge.
 * @param actor - Used only when `origin` is `gateway`. Browser origin is forced to `user`.
 * @param origin - `browser` cannot execute. The Next handler passes `gateway` for system steps.
 * @param expectedSnapshotVersion - Must match, except when this idempotency key is replaying.
 * @param idempotencyKey - A repeat of the same key and command returns the original state and writes nothing.
 * @param planId - Required for a successful `replan`. Must name a live plan in this session.
 * @param providerRunId - Optional evidence. Must already belong to this session.
 * @param reason - Optional short note stored in the audit delta.
 * @returns The resulting state and audit id, or a denial whose audit id is set whenever the session was authenticated.
 * Illegal transitions leave `state` unchanged. Side effects: one audit row, and a work-item patch only when the edge is legal.
 */
export const transitionWorkItem = mutationGeneric({
  args: {
    ...authArgs,
    workItemId: v.string(),
    command: workCommand,
    actor: actorName,
    origin: v.union(v.literal("browser"), v.literal("gateway")),
    idempotencyKey: v.string(),
    planId: v.optional(v.string()),
    providerRunId: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (
      args.idempotencyKey.length < 8 ||
      args.idempotencyKey.length > 200 ||
      containsSecret(args.idempotencyKey)
    ) {
      return deny("INVALID_INPUT", "Idempotency key is not usable.");
    }
    if (args.reason !== undefined && (args.reason.length > 280 || containsSecret(args.reason))) {
      return deny("INVALID_INPUT", "Reason is too long or not allowed.");
    }
    const db = database(ctx);
    const sessionId = auth.session.sessionId;
    if (args.providerRunId !== undefined) {
      const run = await uniqueByIndex(db, "providerRuns", "by_session_and_run", {
        sessionId,
        providerRunId: args.providerRunId,
      });
      if (run === null) {
        const audit = await appendAudit(
          ctx,
          auth.session,
          {
            actor: "system",
            eventType: "work_transition_denied",
            allowed: false,
            reasonCode: "PROVIDER_RUN_NOT_FOUND",
            workItemId: args.workItemId,
            evidenceRefs: [],
          },
          nowMs,
        );
        return deny("INVALID_INPUT", "Provider run is not in this session.", audit.auditEventId);
      }
    }
    const keyOwner = await findByIdempotency(ctx, sessionId, args.idempotencyKey);
    if (keyOwner !== null && str(keyOwner, "workItemId") !== args.workItemId) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "work_transition_denied",
          allowed: false,
          reasonCode: "IDEMPOTENCY_CONFLICT",
          workItemId: args.workItemId,
          evidenceRefs: [args.idempotencyKey],
        },
        nowMs,
      );
      return deny(
        "INVALID_INPUT",
        "Idempotency key is already used by another work item.",
        audit.auditEventId,
      );
    }
    const item = await uniqueByIndex(db, "workItems", "by_session_and_work_item", {
      sessionId,
      workItemId: args.workItemId,
    });
    if (item === null) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "system",
          eventType: "work_transition_denied",
          allowed: false,
          reasonCode: "WORK_ITEM_NOT_FOUND",
          workItemId: args.workItemId,
          evidenceRefs: [],
        },
        nowMs,
      );
      return deny("INVALID_INPUT", "Work item is not in this session.", audit.auditEventId);
    }
    const from = asWorkState(str(item, "state"));
    const storedCommand = optStr(item, "lastCommand");
    let replanPlanReady = args.command !== "replan";
    if (args.command === "replan" && args.planId !== undefined) {
      const plan = await uniqueByIndex(db, "plans", "by_session_and_plan", {
        sessionId,
        planId: args.planId,
      });
      replanPlanReady = plan !== null && plan.invalidated !== true;
    }
    const decision = decideWorkTransition({
      from,
      command: args.command,
      actor: args.actor,
      origin: args.origin,
      expectedSnapshotVersion: args.expectedSnapshotVersion,
      currentSnapshotVersion: auth.session.snapshotVersion,
      workItemSnapshotVersion: numberField(item.snapshotVersion),
      idempotencyKey: args.idempotencyKey,
      storedIdempotencyKey: optStr(item, "idempotencyKey"),
      storedCommand: storedCommand === undefined ? undefined : asWorkCommand(storedCommand),
      storedAuditEventId: optStr(item, "lastAuditEventId"),
      replanPlanReady,
    });
    if (decision.kind === "replay") {
      return {
        ok: true as const,
        workItemId: args.workItemId,
        state: decision.state,
        auditEventId: decision.auditEventId,
        idempotentReplay: true as const,
        snapshotVersion: auth.session.snapshotVersion,
      };
    }
    if (decision.kind === "deny") {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: decision.actor,
          eventType: "work_transition_denied",
          allowed: false,
          reasonCode: decision.reasonCode,
          workItemId: args.workItemId,
          evidenceRefs: [],
          providerRunId: args.providerRunId,
          delta: {
            from,
            command: args.command,
            ...(args.reason === undefined ? {} : { reason: args.reason }),
          },
        },
        nowMs,
      );
      return deny(decision.code, denialMessage(decision.reasonCode), audit.auditEventId);
    }
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: decision.actor,
        eventType: "work_transition",
        allowed: true,
        reasonCode: decision.reasonCode,
        workItemId: args.workItemId,
        evidenceRefs: args.planId === undefined ? [] : [args.planId],
        providerRunId: args.providerRunId,
        delta: {
          from,
          to: decision.to,
          command: args.command,
          ...(args.reason === undefined ? {} : { reason: args.reason }),
        },
      },
      nowMs,
    );
    await db.patch(item._id, {
      state: decision.to,
      updatedAt: isoFromMs(nowMs),
      idempotencyKey: args.idempotencyKey,
      lastCommand: args.command,
      lastAuditEventId: audit.auditEventId,
      ...(args.command === "replan" && args.planId !== undefined ? { planId: args.planId } : {}),
    });
    return {
      ok: true as const,
      workItemId: args.workItemId,
      state: decision.to,
      auditEventId: audit.auditEventId,
      idempotentReplay: false as const,
      snapshotVersion: auth.session.snapshotVersion,
    };
  },
});

async function findByIdempotency(ctx: { db: unknown }, sessionId: string, idempotencyKey: string) {
  const rows = await collectByIndex(database(ctx), "workItems", "by_session_and_idempotency_key", {
    sessionId,
    idempotencyKey,
  });
  return rows[0] ?? null;
}

function asWorkState(value: string): WorkState {
  if (!WORK_STATES.includes(value as WorkState))
    throw new Error("Stored work state is not in the contract.");
  return value as WorkState;
}

function asWorkCommand(value: string): WorkCommand {
  if (!WORK_COMMANDS.includes(value as WorkCommand)) {
    throw new Error("Stored work command is not in the contract.");
  }
  return value as WorkCommand;
}

function numberField(value: unknown): number {
  if (typeof value !== "number") throw new Error("Expected snapshotVersion to be a number.");
  return value;
}

function denialMessage(reasonCode: string): string {
  if (reasonCode === "STALE_VERSION" || reasonCode === "STALE_WORK_ITEM") {
    return "Snapshot version is stale.";
  }
  if (reasonCode === "BROWSER_EXECUTE") return "Browser-origin execute is not allowed.";
  if (reasonCode === "CLAUDE_CANNOT_ACT") return "Claude cannot change a work item.";
  if (reasonCode === "REPLAN_REQUIRES_PLAN") return "Replan requires a live plan in this session.";
  if (reasonCode === "IDEMPOTENCY_CONFLICT")
    return "Idempotency key was already used for a different command.";
  return "That work-item transition is not allowed.";
}
