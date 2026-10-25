/**
 * @module
 * Extension pairing codes and read-only capabilities.
 *
 * The plaintext code and the bearer token are returned once. Rows store SHA-256
 * only. A capability cannot change balances, plans, or work items.
 */
import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import {
  EXTENSION_CAPABILITY_TTL_MS,
  PAIRING_CODE_TTL_MS,
  PAIRING_COMPLETE_LIMIT,
  PAIRING_COMPLETE_WINDOW_MS,
  PAIRING_START_LIMIT,
  PAIRING_START_WINDOW_MS,
  drawPairingCode,
  formatPairingCode,
  normalizePairingCode,
} from "../lib/extension/codes";
import { asSession, type SessionRecord } from "./auth";
import { appendAudit, mutationAuth } from "./auditWrite";
import { sha256Hex } from "./lib/crypto";
import { collectByIndex, database, uniqueByIndex } from "./lib/db";
import { randomToken } from "./lib/ids";
import { deny } from "./lib/outcome";
import { isExpired, isoFromMs } from "./lib/time";
import { num, optStr, str } from "./lib/values";
import { loadWorkspaceSnapshot } from "./workspace";

const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const INVALID_CODE = "Pairing code is not valid.";
const INVALID_CAPABILITY = "Extension capability is not valid.";

/**
 * Mints a single-use pairing code for the signed-in demo session.
 *
 * @param sessionId - Demo session.
 * @param sessionToken - Cookie secret. Compared as a hash. Not stored.
 * @returns The display code, expiry, and persona. The code is not written to the audit log.
 * A sixth code inside ten minutes is `RATE_LIMITED` and stores nothing new.
 * Side effects: one pairing row and one audit event. Does not change `snapshotVersion`.
 */
export const startExtensionPairing = mutationGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    const db = database(ctx);
    const existing = await collectByIndex(db, "extensionPairingCodes", "by_session", {
      sessionId: auth.session.sessionId,
    });
    const recent = existing.filter(
      (row) =>
        nowMs - num(row, "createdAtMs") < PAIRING_START_WINDOW_MS &&
        nowMs - num(row, "createdAtMs") >= 0,
    );
    if (recent.length >= PAIRING_START_LIMIT) {
      return deny("RATE_LIMITED", "Too many pairing codes. Wait a few minutes.");
    }
    const compact = drawPairingCode();
    const expiresAt = isoFromMs(nowMs + PAIRING_CODE_TTL_MS);
    await db.insert("extensionPairingCodes", {
      sessionId: auth.session.sessionId,
      codeHash: await sha256Hex(compact),
      personaId: auth.session.personaId,
      createdAt: isoFromMs(nowMs),
      createdAtMs: nowMs,
      expiresAt,
    });
    await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: "extension_pairing_started",
        allowed: true,
        reasonCode: "EXTENSION_PAIRING_STARTED",
        evidenceRefs: [],
      },
      nowMs,
    );
    return {
      ok: true as const,
      code: formatPairingCode(compact),
      expiresAt,
      personaId: auth.session.personaId,
    };
  },
});

/**
 * Exchanges a pairing code for a purchase-impact capability.
 *
 * @param code - The display code or the compact code. Hashed before lookup.
 * @param extensionOrigin - `chrome-extension://` origin that will send the token later.
 * @returns The token once, plus expiry, persona, and scope. A used, expired, or unknown code returns no token.
 * Eight attempts per origin per ten minutes return `RATE_LIMITED`.
 * Side effects: marks the code consumed, inserts the capability hash, appends an audit event.
 * Does not change balances or `snapshotVersion`.
 */
export const completeExtensionPairing = mutationGeneric({
  args: { code: v.string(), extensionOrigin: v.string() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const db = database(ctx);
    if (!EXTENSION_ORIGIN.test(args.extensionOrigin)) {
      return deny("FORBIDDEN", "This extension origin is not allowed.");
    }
    const bucket = `xrate_${(await sha256Hex(args.extensionOrigin)).slice(0, 20)}`;
    const hits = await collectByIndex(db, "extensionRateHits", "by_session", { sessionId: bucket });
    for (const hit of hits) {
      if (nowMs - num(hit, "createdAtMs") >= PAIRING_COMPLETE_WINDOW_MS) await db.delete(hit._id);
    }
    const recent = hits.filter(
      (hit) =>
        nowMs - num(hit, "createdAtMs") < PAIRING_COMPLETE_WINDOW_MS &&
        nowMs - num(hit, "createdAtMs") >= 0,
    );
    await db.insert("extensionRateHits", { sessionId: bucket, createdAtMs: nowMs });
    if (recent.length >= PAIRING_COMPLETE_LIMIT) {
      return deny("RATE_LIMITED", "Too many pairing attempts. Wait a few minutes.");
    }
    const compact = normalizePairingCode(args.code);
    if (!compact) return deny("UNAUTHENTICATED", INVALID_CODE);
    const row = await uniqueByIndex(db, "extensionPairingCodes", "by_code_hash", {
      codeHash: await sha256Hex(compact),
    });
    if (row === null || optStr(row, "consumedAt") || isExpired(str(row, "expiresAt"), nowMs)) {
      return deny("UNAUTHENTICATED", INVALID_CODE);
    }
    const sessionDoc = await uniqueByIndex(db, "demoSessions", "by_session", {
      sessionId: str(row, "sessionId"),
    });
    if (sessionDoc === null) return deny("UNAUTHENTICATED", INVALID_CODE);
    const session = asSession(sessionDoc);
    if (isExpired(session.expiresAt, nowMs)) return deny("UNAUTHENTICATED", INVALID_CODE);
    const token = randomToken();
    const expiresAt = isoFromMs(nowMs + EXTENSION_CAPABILITY_TTL_MS);
    await db.patch(row._id, { consumedAt: isoFromMs(nowMs) });
    await db.insert("extensionCapabilities", {
      sessionId: session.sessionId,
      tokenHash: await sha256Hex(token),
      personaId: session.personaId,
      scope: "purchase_impact" as const,
      extensionOrigin: args.extensionOrigin,
      createdAt: isoFromMs(nowMs),
      expiresAt,
    });
    await appendAudit(
      ctx,
      session,
      {
        actor: "user",
        eventType: "extension_paired",
        allowed: true,
        reasonCode: "EXTENSION_PAIRED",
        evidenceRefs: [],
      },
      nowMs,
    );
    return {
      ok: true as const,
      token,
      expiresAt,
      personaId: session.personaId,
      scope: "purchase_impact" as const,
      sessionId: session.sessionId,
    };
  },
});

/**
 * Checks a bearer token for purchase-impact.
 *
 * @param token - 64 hex characters. Hashed before lookup. Not stored.
 * @param extensionOrigin - Must match the origin that exchanged the code.
 * @returns Session id, persona, scope, expiry, and the current snapshot counter.
 * Revoked, expired, and unknown tokens share one message and do not reveal which.
 * Side effects: a read only.
 */
/**
 * Resolves a bearer token to its demo session.
 *
 * @param ctx - Convex context.
 * @param token - 64 hex characters. Hashed before lookup. Not stored.
 * @param extensionOrigin - Must match the origin that exchanged the code.
 * @param nowMs - Server clock in milliseconds.
 * @returns The session and capability expiry, or a denial that does not say which check failed.
 * Side effects: reads only.
 */
async function pairedSession(
  ctx: { db: unknown },
  token: string,
  extensionOrigin: string,
  nowMs: number,
): Promise<{ ok: true; session: SessionRecord; expiresAt: string } | ReturnType<typeof deny>> {
  if (!TOKEN.test(token)) return deny("UNAUTHENTICATED", INVALID_CAPABILITY);
  const db = database(ctx);
  const row = await uniqueByIndex(db, "extensionCapabilities", "by_token_hash", {
    tokenHash: await sha256Hex(token),
  });
  if (row === null || optStr(row, "revokedAt") || isExpired(str(row, "expiresAt"), nowMs)) {
    return deny("UNAUTHENTICATED", INVALID_CAPABILITY);
  }
  if (str(row, "extensionOrigin") !== extensionOrigin || str(row, "scope") !== "purchase_impact") {
    return deny("FORBIDDEN", "This extension origin is not paired.");
  }
  const sessionDoc = await uniqueByIndex(db, "demoSessions", "by_session", {
    sessionId: str(row, "sessionId"),
  });
  if (sessionDoc === null) return deny("UNAUTHENTICATED", INVALID_CAPABILITY);
  const session = asSession(sessionDoc);
  if (isExpired(session.expiresAt, nowMs)) return deny("UNAUTHENTICATED", INVALID_CAPABILITY);
  return { ok: true, session, expiresAt: str(row, "expiresAt") };
}

export const readExtensionCapability = queryGeneric({
  args: { token: v.string(), extensionOrigin: v.string() },
  handler: async (ctx, args) => {
    const paired = await pairedSession(ctx, args.token, args.extensionOrigin, Date.now());
    if (!paired.ok) return paired;
    return {
      ok: true as const,
      sessionId: paired.session.sessionId,
      personaId: paired.session.personaId,
      scope: "purchase_impact" as const,
      expiresAt: paired.expiresAt,
      snapshotVersion: paired.session.snapshotVersion,
    };
  },
});

/**
 * Reads the paired workspace for a purchase-impact preview.
 *
 * @param token - Bearer token. Hashed before lookup. Not returned.
 * @param extensionOrigin - Must match the paired origin.
 * @returns The workspace document, or the same denial as `readExtensionCapability`.
 * The session secret is not included.
 * Side effects: a read only. Balances, plans, and the snapshot counter stay put.
 */
export const readPurchaseImpactWorkspace = queryGeneric({
  args: { token: v.string(), extensionOrigin: v.string() },
  handler: async (ctx, args) => {
    const paired = await pairedSession(ctx, args.token, args.extensionOrigin, Date.now());
    if (!paired.ok) return paired;
    const workspace = await loadWorkspaceSnapshot(ctx, paired.session);
    return { ok: true as const, workspace };
  },
});

/**
 * Revokes one capability.
 *
 * @param token - Bearer token. A token that is already revoked still reports `revoked: true`.
 * @param extensionOrigin - Must match the paired origin. A mismatch is `FORBIDDEN` and does not revoke.
 * @returns Whether a capability row for this token is revoked.
 * Side effects: sets `revokedAt` and appends an audit event the first time. No balance change.
 */
export const revokeExtensionCapability = mutationGeneric({
  args: { token: v.string(), extensionOrigin: v.string() },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    if (!TOKEN.test(args.token) || !EXTENSION_ORIGIN.test(args.extensionOrigin)) {
      return { ok: true as const, revoked: false };
    }
    const db = database(ctx);
    const row = await uniqueByIndex(db, "extensionCapabilities", "by_token_hash", {
      tokenHash: await sha256Hex(args.token),
    });
    if (row === null) return { ok: true as const, revoked: false };
    if (str(row, "extensionOrigin") !== args.extensionOrigin) {
      return deny("FORBIDDEN", "This extension origin is not paired.");
    }
    if (!optStr(row, "revokedAt")) {
      await db.patch(row._id, { revokedAt: isoFromMs(nowMs) });
      const sessionDoc = await uniqueByIndex(db, "demoSessions", "by_session", {
        sessionId: str(row, "sessionId"),
      });
      if (sessionDoc !== null) {
        await appendAudit(
          ctx,
          asSession(sessionDoc),
          {
            actor: "user",
            eventType: "extension_disconnected",
            allowed: true,
            reasonCode: "EXTENSION_DISCONNECTED",
            evidenceRefs: [],
          },
          nowMs,
        );
      }
    }
    return { ok: true as const, revoked: true };
  },
});
