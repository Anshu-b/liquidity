/**
 * @module
 * Demo session create, read, reset, and snapshot history.
 *
 * `createDemoSession` is the only function that does not take a token. It
 * returns the token once. Every later call passes that token, and the server
 * compares its SHA-256 to `secretHash`. Reset replaces seed rows, invalidates
 * plans, and bumps `snapshotVersion`. It does not delete audit rows or plans.
 */

import { mutationGeneric, queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { CONTRACT_SCHEMA_VERSION } from "../lib/contracts/version";
import { appendAudit, mutationAuth } from "./auditWrite";
import { asSession, authenticate } from "./auth";
import { demoPersonaId } from "./validators";
import { auditGenesis } from "./lib/auditChain";
import { sha256Hex } from "./lib/crypto";
import { collectByIndex, database, uniqueByIndex } from "./lib/db";
import { randomId, randomToken } from "./lib/ids";
import { deny } from "./lib/outcome";
import { isoFromMs, resetRateLimited, SESSION_TTL_MS } from "./lib/time";
import { num, str } from "./lib/values";
import {
  bumpSnapshot,
  deleteSeed,
  insertSeed,
  invalidateCurrentPlans,
  listSnapshotRows,
} from "./lifecycle";

const sessionArgs = {
  sessionId: v.string(),
  sessionToken: v.string(),
};

/**
 * Creates a session, clones the chosen seed, and returns the token once.
 *
 * @param personaId - `alex` or `jordan`. Chooses the seed. Not an authorization scope.
 * @returns Session id, token, persona, snapshot version 1, and expiry. Version is a counter, not cents.
 * The token is 64 hex characters (256 bits). It is not written to the database.
 * @throws When the seed cannot be cloned. Nothing is stored, because the mutation rolls back.
 * Side effects: inserts the session, seed rows, snapshot history, and the first audit event.
 */
export const createDemoSession = mutationGeneric({
  args: { personaId: demoPersonaId },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const sessionId = randomId("ses");
    const sessionToken = randomToken();
    const createdAt = isoFromMs(nowMs);
    const expiresAt = isoFromMs(nowMs + SESSION_TTL_MS);
    const db = database(ctx);
    await db.insert("demoSessions", {
      sessionId,
      secretHash: await sha256Hex(sessionToken),
      personaId: args.personaId,
      snapshotVersion: 1,
      contractSchemaVersion: CONTRACT_SCHEMA_VERSION,
      createdAt,
      expiresAt,
      auditHead: await auditGenesis(sessionId),
    });
    await db.insert("snapshotVersions", {
      sessionId,
      version: 1,
      reason: "session_created",
      createdAt,
    });
    await insertSeed(ctx, sessionId, args.personaId);
    const created = await uniqueByIndex(db, "demoSessions", "by_session", { sessionId });
    if (created === null) throw new Error("Session insert was not visible.");
    await appendAudit(
      ctx,
      asSession(created),
      {
        actor: "system",
        eventType: "session_created",
        allowed: true,
        reasonCode: "SESSION_CREATED",
        evidenceRefs: [args.personaId],
      },
      nowMs,
    );
    return {
      ok: true as const,
      sessionId,
      sessionToken,
      personaId: args.personaId,
      snapshotVersion: 1,
      expiresAt,
    };
  },
});

/**
 * Reads a session after checking the token hash.
 * This is a Convex query, so a subscribed client reruns it when the session row changes.
 *
 * @param sessionId - Session id returned by create.
 * @param sessionToken - Secret whose SHA-256 must match `secretHash`.
 * @returns Persona, expiry, and the current snapshot counter. Does not return the hash or the token.
 * @throws ConvexError `UNAUTHENTICATED` when the token is wrong, the id is unknown, or the session expired.
 * Side effects: none.
 */
export const readDemoSession = queryGeneric({
  args: sessionArgs,
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    return {
      sessionId: auth.session.sessionId,
      personaId: auth.session.personaId,
      expiresAt: auth.session.expiresAt,
      snapshotVersion: auth.session.snapshotVersion,
      createdAt: auth.session.createdAt,
    };
  },
});

/**
 * Restores the canonical seed and bumps the snapshot counter.
 *
 * @param sessionId - Session to reset.
 * @param sessionToken - Current secret.
 * @param expectedSnapshotVersion - Must equal the stored counter. A mismatch changes nothing.
 * @returns The new counter. At most five resets are accepted per minute.
 * A stale version or a rate limit returns `ok: false` and an audit id. Balances stay as they were.
 * Side effects on success: replaces seed rows, invalidates plans, deletes scenario events, appends history and an audit event.
 */
export const resetDemoSession = mutationGeneric({
  args: { ...sessionArgs, expectedSnapshotVersion: v.number() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    const version = auth.session.snapshotVersion;
    if (
      version !== args.expectedSnapshotVersion ||
      !Number.isSafeInteger(args.expectedSnapshotVersion)
    ) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "user",
          eventType: "session_reset_denied",
          allowed: false,
          reasonCode: "STALE_VERSION",
          evidenceRefs: [],
          delta: { expected: args.expectedSnapshotVersion, current: version },
        },
        nowMs,
      );
      return deny("STALE_VERSION", "Snapshot version is stale.", audit.auditEventId);
    }
    const history = await listSnapshotRows(ctx, auth.session.sessionId);
    const resetTimes = history
      .filter((row) => row.reason === "session_reset")
      .map((row) => Date.parse(str(row, "createdAt")))
      .filter((stamp) => !Number.isNaN(stamp));
    if (resetRateLimited(resetTimes, nowMs)) {
      const audit = await appendAudit(
        ctx,
        auth.session,
        {
          actor: "user",
          eventType: "session_reset_denied",
          allowed: false,
          reasonCode: "RATE_LIMITED",
          evidenceRefs: [],
        },
        nowMs,
      );
      return deny(
        "RATE_LIMITED",
        "Reset is rate limited. Wait before resetting this session again.",
        audit.auditEventId,
      );
    }
    await deleteSeed(ctx, auth.session.sessionId);
    await insertSeed(ctx, auth.session.sessionId, auth.session.personaId);
    const invalidatedPlanIds = await invalidateCurrentPlans(ctx, auth.session.sessionId);
    const snapshotVersion = await bumpSnapshot(ctx, auth.session, "session_reset", nowMs);
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "session_reset",
        allowed: true,
        reasonCode: "SESSION_RESET",
        evidenceRefs: invalidatedPlanIds,
        delta: { fromVersion: version, toVersion: snapshotVersion },
      },
      nowMs,
    );
    return {
      ok: true as const,
      sessionId: auth.session.sessionId,
      personaId: auth.session.personaId,
      snapshotVersion,
      invalidatedPlanIds,
      auditEventId: audit.auditEventId,
    };
  },
});

/**
 * Lists snapshot history for the authenticated session, oldest first.
 * Subscribers rerun when a reset, scenario, or invalidation appends a row.
 *
 * @param sessionId - Session id.
 * @param sessionToken - Secret.
 * @returns History rows. `version` is the counter. `forecastHash` is omitted when the writer had none.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const listSnapshotHistory = queryGeneric({
  args: sessionArgs,
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    const rows = await collectByIndex(database(ctx), "snapshotVersions", "by_session", {
      sessionId: auth.session.sessionId,
    });
    return rows.map((row) => ({
      version: num(row, "version"),
      reason: str(row, "reason"),
      createdAt: str(row, "createdAt"),
      forecastHash: typeof row.forecastHash === "string" ? row.forecastHash : null,
    }));
  },
});
