/**
 * @module
 * Session authentication for every query and mutation except create.
 * The caller passes the token. The server compares SHA-256(token) to `secretHash`.
 * A mismatch writes nothing, so an attacker cannot append to a victim's audit log.
 */

import { hexEqual, sha256Hex } from "./lib/crypto";
import { database, uniqueByIndex } from "./lib/db";
import { SESSION_TOKEN_LENGTH } from "./lib/ids";
import { isExpired } from "./lib/time";
import { num, str, type Doc } from "./lib/values";

/** A session row the rest of the backend may trust. */
export interface SessionRecord {
  _id: string;
  sessionId: string;
  secretHash: string;
  personaId: "alex" | "jordan";
  snapshotVersion: number;
  contractSchemaVersion: string;
  createdAt: string;
  expiresAt: string;
  auditHead: string;
}

/** Message used for a missing session and a wrong token, so the two are not distinct. */
export const UNAUTHENTICATED_MESSAGE = "Session token is not valid.";

/** Message used when the token matched and the session is past `expiresAt`. */
export const EXPIRED_MESSAGE = "Session has expired.";

/** Successful authentication. */
export type AuthOk = { ok: true; session: SessionRecord };

/** Failed authentication. `session` is set only when the token matched an expired row. */
export type AuthFail = {
  ok: false;
  code: "UNAUTHENTICATED";
  message: string;
  session?: SessionRecord;
};

/**
 * Checks the token hash and the expiry.
 *
 * @param ctx - Convex query or mutation context.
 * @param sessionId - Session the caller claims.
 * @param sessionToken - 64-hex-character secret. Not stored and not returned.
 * @param nowMs - Server clock in milliseconds.
 * @returns The session, or a failure that does not reveal whether the id exists.
 * Side effects: reads `demoSessions`.
 */
export async function authenticate(
  ctx: { db: unknown },
  sessionId: string,
  sessionToken: string,
  nowMs: number,
): Promise<AuthOk | AuthFail> {
  if (sessionToken.length !== SESSION_TOKEN_LENGTH) {
    return { ok: false, code: "UNAUTHENTICATED", message: UNAUTHENTICATED_MESSAGE };
  }
  const db = database(ctx);
  const row = await uniqueByIndex(db, "demoSessions", "by_session", { sessionId });
  if (row === null) {
    return { ok: false, code: "UNAUTHENTICATED", message: UNAUTHENTICATED_MESSAGE };
  }
  const session = asSession(row);
  const digest = await sha256Hex(sessionToken);
  if (!hexEqual(digest, session.secretHash)) {
    return { ok: false, code: "UNAUTHENTICATED", message: UNAUTHENTICATED_MESSAGE };
  }
  if (isExpired(session.expiresAt, nowMs)) {
    return { ok: false, code: "UNAUTHENTICATED", message: EXPIRED_MESSAGE, session };
  }
  return { ok: true, session };
}

/**
 * Reads the session fields this backend uses.
 *
 * @param doc - `demoSessions` row.
 * @returns The narrowed record.
 * @throws If a required field has the wrong type, or the persona is not alex or jordan.
 * Side effects: none.
 */
export function asSession(doc: Doc): SessionRecord {
  const personaId = str(doc, "personaId");
  if (personaId !== "alex" && personaId !== "jordan") {
    throw new Error("Session persona is not alex or jordan.");
  }
  return {
    _id: doc._id,
    sessionId: str(doc, "sessionId"),
    secretHash: str(doc, "secretHash"),
    personaId,
    snapshotVersion: num(doc, "snapshotVersion"),
    contractSchemaVersion: str(doc, "contractSchemaVersion"),
    createdAt: str(doc, "createdAt"),
    expiresAt: str(doc, "expiresAt"),
    auditHead: str(doc, "auditHead"),
  };
}
