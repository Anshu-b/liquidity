/**
 * @module
 * Clones the session's own persona into seed rows.
 * Create and reset call `insertSeed` directly so the clone is in the same
 * transaction. This mutation repairs a session that has no account rows yet.
 * It does not accept a persona id. The session row is the scope.
 */

import { mutationGeneric } from "convex/server";
import { v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { collectByIndex, database } from "./lib/db";
import { deny } from "./lib/outcome";
import { insertSeed } from "./lifecycle";

/**
 * Inserts the canonical seed when this session has no rows yet.
 *
 * @param sessionId - Authenticated session.
 * @param sessionToken - Secret whose hash must match.
 * @returns `alreadyCloned: true` when accounts already exist. No write happens in that case.
 * A partial seed returns `INVALID_INPUT` and does not delete anything. Reset is the repair for that.
 * Side effects on an empty session: inserts seed rows and one audit event. Does not bump the snapshot counter.
 */
export const clonePersonaSeed = mutationGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    const db = database(ctx);
    const accounts = await collectByIndex(db, "accounts", "by_session_and_persona", {
      sessionId: auth.session.sessionId,
    });
    if (accounts.length > 0) {
      return {
        ok: true as const,
        alreadyCloned: true,
        personaId: auth.session.personaId,
        snapshotVersion: auth.session.snapshotVersion,
      };
    }
    const personas = await collectByIndex(db, "personas", "by_session", {
      sessionId: auth.session.sessionId,
    });
    if (personas.length > 0) {
      return deny(
        "INVALID_INPUT",
        "Seed rows are partial. Reset the session instead of cloning again.",
      );
    }
    await insertSeed(ctx, auth.session.sessionId, auth.session.personaId);
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "system",
        eventType: "seed_cloned",
        allowed: true,
        reasonCode: "SEED_CLONED",
        evidenceRefs: [auth.session.personaId],
      },
      nowMs,
    );
    return {
      ok: true as const,
      alreadyCloned: false,
      personaId: auth.session.personaId,
      snapshotVersion: auth.session.snapshotVersion,
      auditEventId: audit.auditEventId,
    };
  },
});
