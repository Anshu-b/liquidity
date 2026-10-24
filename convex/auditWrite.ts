/**
 * @module
 * Appends one audit event and advances `demoSessions.auditHead`.
 * Denials use this helper and then return. They do not throw, because a throw
 * would roll the audit insert back with the rest of the mutation.
 */

import type { SessionRecord } from "./auth";
import { asSession, authenticate } from "./auth";
import { deny, type Denied } from "./lib/outcome";
import { canonicalAuditBody, linkAuditEvent, type AuditBody } from "./lib/auditChain";
import { database, uniqueByIndex } from "./lib/db";
import { randomId } from "./lib/ids";
import { containsSecret } from "./lib/sanitize";
import { isoFromMs } from "./lib/time";
import { omitUndefined } from "./lib/values";

/** What the caller wants recorded. Hashes are computed here. */
export interface AuditDraft {
  actor: string;
  eventType: string;
  allowed: boolean;
  reasonCode: string;
  workItemId?: string;
  providerRunId?: string;
  evidenceRefs?: readonly string[];
  delta?: Record<string, unknown>;
}

/**
 * Inserts an audit row linked to the session's current head.
 *
 * @param ctx - Convex mutation context.
 * @param session - Session that was authenticated, or the row just created.
 * @param draft - Event body. Must not contain a credential-shaped string.
 * @param nowMs - Server clock. Becomes the event timestamp.
 * @returns The contract id and the new head.
 * @throws If `delta` or `reasonCode` looks like a secret, or the session row disappeared.
 * The throw rolls the mutation back, which is what we want for a secret.
 * Side effects: inserts `auditEvents` and patches `demoSessions.auditHead`.
 */
export async function appendAudit(
  ctx: { db: unknown },
  session: SessionRecord,
  draft: AuditDraft,
  nowMs: number,
): Promise<{ auditEventId: string; afterHash: string }> {
  if (
    containsSecret(draft.delta) ||
    containsSecret(draft.reasonCode) ||
    containsSecret(draft.eventType)
  ) {
    throw new Error("Refusing to store an audit value that looks like a secret.");
  }
  const db = database(ctx);
  const fresh = await uniqueByIndex(db, "demoSessions", "by_session", {
    sessionId: session.sessionId,
  });
  if (fresh === null) throw new Error("Session disappeared before the audit append.");
  const current = asSession(fresh);
  const auditEventId = randomId("aud");
  const body: AuditBody = {
    sessionId: current.sessionId,
    auditEventId,
    timestamp: isoFromMs(nowMs),
    actor: draft.actor,
    eventType: draft.eventType,
    allowed: draft.allowed,
    reasonCode: draft.reasonCode,
    evidenceRefs: draft.evidenceRefs === undefined ? [] : [...draft.evidenceRefs],
    ...(draft.workItemId === undefined ? {} : { workItemId: draft.workItemId }),
    ...(draft.providerRunId === undefined ? {} : { providerRunId: draft.providerRunId }),
    ...(draft.delta === undefined ? {} : { delta: draft.delta }),
  };
  const linked = await linkAuditEvent(current.auditHead, body);
  await db.insert(
    "auditEvents",
    omitUndefined({
      sessionId: body.sessionId,
      auditEventId,
      timestamp: body.timestamp,
      actor: body.actor,
      eventType: body.eventType,
      workItemId: body.workItemId,
      allowed: body.allowed,
      reasonCode: body.reasonCode,
      beforeHash: linked.beforeHash,
      afterHash: linked.afterHash,
      delta: body.delta,
      evidenceRefs: [...body.evidenceRefs],
      providerRunId: body.providerRunId,
    }),
  );
  await db.patch(current._id, { auditHead: linked.afterHash });
  return { auditEventId, afterHash: linked.afterHash };
}

/**
 * Authenticates a mutation. A wrong token returns a denial and writes nothing.
 * An expired token that still matches the hash appends `session_expired` and
 * returns a denial, because that write cannot leak another session.
 *
 * @param ctx - Convex mutation context.
 * @param sessionId - Claimed session.
 * @param sessionToken - Secret. Not stored.
 * @param nowMs - Server clock in milliseconds.
 * @returns The session, or a denial. Expired denials include `auditEventId`.
 * Side effects: a read, plus one audit row when the token matches an expired session.
 */
export async function mutationAuth(
  ctx: { db: unknown },
  sessionId: string,
  sessionToken: string,
  nowMs: number,
): Promise<{ ok: true; session: SessionRecord } | Denied> {
  const auth = await authenticate(ctx, sessionId, sessionToken, nowMs);
  if (auth.ok) return auth;
  if (auth.session === undefined) return deny("UNAUTHENTICATED", auth.message);
  const audit = await appendAudit(
    ctx,
    auth.session,
    {
      actor: "system",
      eventType: "session_expired",
      allowed: false,
      reasonCode: "SESSION_EXPIRED",
      evidenceRefs: [],
    },
    nowMs,
  );
  return deny("UNAUTHENTICATED", auth.message, audit.auditEventId);
}

/**
 * Confirms the canonical body used for a hash matches what we store.
 * Exported so tests can show the stored fields are the hashed fields.
 *
 * @param body - Audit body.
 * @returns Canonical JSON.
 * Side effects: none.
 */
export function auditCanonicalPreview(body: AuditBody): string {
  return canonicalAuditBody(body);
}
