/**
 * @module
 * Scenario injections.
 * Records the event, invalidates plans, and bumps the snapshot counter.
 * Does not move a paycheck date or reprice a holding. The Next handler reads
 * `scenarioEvents` from the workspace and applies the event in the finance engine.
 */

import { mutationGeneric, queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { authenticate } from "./auth";
import { scenarioCompatible, type ScenarioEventName } from "./lib/scenarioCompat";
import { collectByIndex, database } from "./lib/db";
import { deny } from "./lib/outcome";
import { randomId } from "./lib/ids";
import { isoFromMs } from "./lib/time";
import { num, str } from "./lib/values";
import { bumpSnapshot, invalidateCurrentPlans } from "./lifecycle";
import { scenarioEventName } from "./validators";

/**
 * Appends one scenario event when the seed can represent it.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param expectedSnapshotVersion - Must match. A mismatch does not insert the event or change plans.
 * @param event - `payroll_delayed`, `emergency_expense`, `reject_transfer`, or `market_drop_25pct`.
 * @returns The new counter, the event id, and the invalidated plan ids.
 * An incompatible event returns `INVALID_INPUT`, writes a denial audit row, and leaves the counter alone.
 * Side effects on success: one scenario row, invalidated plans, snapshot history, and an audit event.
 */
export const injectScenarioEvent = mutationGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    expectedSnapshotVersion: v.number(),
    event: scenarioEventName,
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
          actor: "user",
          eventType: "scenario_denied",
          allowed: false,
          reasonCode: "STALE_VERSION",
          evidenceRefs: [args.event],
          delta: { expected: args.expectedSnapshotVersion, current: auth.session.snapshotVersion },
        },
        nowMs,
      );
      return deny("STALE_VERSION", "Snapshot version is stale.", audit.auditEventId);
    }
    const db = database(ctx);
    const sessionId = auth.session.sessionId;
    const [inflows, holdings] = await Promise.all([
      collectByIndex(db, "inflows", "by_session_and_date", { sessionId }),
      collectByIndex(db, "holdings", "by_session_and_account", { sessionId }),
    ]);
    const compat = scenarioCompatible(args.event as ScenarioEventName, {
      unverifiedInflowCount: inflows.filter((row) => row.verified === false).length,
      holdingCount: holdings.length,
    });
    if (!compat.ok) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "user",
          eventType: "scenario_denied",
          allowed: false,
          reasonCode: compat.reasonCode,
          evidenceRefs: [args.event],
        },
        nowMs,
      );
      return deny("INVALID_INPUT", compat.message, audit.auditEventId);
    }
    const eventId = randomId("evt");
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, sessionId);
    const snapshotVersion = await bumpSnapshot(ctx, auth.session, "scenario_injected", nowMs);
    await db.insert("scenarioEvents", {
      sessionId,
      eventId,
      event: args.event,
      snapshotVersion,
      insertedAt: isoFromMs(nowMs),
    });
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "scenario_injected",
        allowed: true,
        reasonCode: "SCENARIO_INJECTED",
        evidenceRefs: [eventId, ...invalidatedPlanIds],
        delta: { event: args.event, snapshotVersion },
      },
      nowMs,
    );
    return {
      ok: true as const,
      snapshotVersion,
      insertedEventId: eventId,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Lists scenario events for the session. Included in the workspace query as well.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @returns Events in insertion order. `snapshotVersion` is the counter after the injection.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const listScenarioEvents = queryGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    const rows = await collectByIndex(database(ctx), "scenarioEvents", "by_session", {
      sessionId: auth.session.sessionId,
    });
    return rows.map((row) => ({
      id: str(row, "eventId"),
      event: str(row, "event"),
      snapshotVersion: num(row, "snapshotVersion"),
      insertedAt: str(row, "insertedAt"),
    }));
  },
});
