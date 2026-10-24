/**
 * @module
 * Hash chain for the append-only audit log.
 *
 * `beforeHash` of event N is `afterHash` of event N-1. The first event's
 * `beforeHash` is the genesis digest of the session id. `afterHash` commits
 * to the previous digest and to a canonical encoding of the event body.
 * `demoSessions.auditHead` stores the latest `afterHash` and is patched on
 * every append so Convex's optimistic concurrency keeps the chain linear.
 */

import { sha256Hex } from "./crypto";

/** Fields covered by `afterHash`. Hashes themselves are not inside the body. */
export interface AuditBody {
  sessionId: string;
  auditEventId: string;
  timestamp: string;
  actor: string;
  eventType: string;
  workItemId?: string;
  allowed: boolean;
  reasonCode: string;
  evidenceRefs: readonly string[];
  providerRunId?: string;
  delta?: Record<string, unknown>;
}

/** An event plus the links that were stored. */
export type LinkedAuditEvent = AuditBody & { beforeHash: string; afterHash: string };

const GENESIS_LABEL = "liquidity-audit-v1";

/**
 * Genesis digest for a session. It is not an audit row.
 *
 * @param sessionId - Session whose chain this starts.
 * @returns SHA-256 hex of the label and the session id.
 * Side effects: none.
 */
export async function auditGenesis(sessionId: string): Promise<string> {
  return sha256Hex(`${GENESIS_LABEL}\n${sessionId}`);
}

/**
 * Stable JSON for an audit body. Object keys are sorted. Undefined is null.
 *
 * @param body - Event fields, without hashes.
 * @returns The canonical string that `afterHash` covers.
 * Side effects: none.
 */
export function canonicalAuditBody(body: AuditBody): string {
  const payload = {
    actor: body.actor,
    allowed: body.allowed,
    auditEventId: body.auditEventId,
    delta: body.delta === undefined ? null : canonicalize(body.delta),
    eventType: body.eventType,
    evidenceRefs: [...body.evidenceRefs],
    providerRunId: body.providerRunId ?? null,
    reasonCode: body.reasonCode,
    sessionId: body.sessionId,
    timestamp: body.timestamp,
    workItemId: body.workItemId ?? null,
  };
  return JSON.stringify(payload);
}

/**
 * Links one event onto the previous digest.
 *
 * @param previousHash - Genesis, or the previous event's `afterHash`.
 * @param body - Event fields, without hashes.
 * @returns The hashes to store. `beforeHash` equals `previousHash`.
 * Side effects: none.
 */
export async function linkAuditEvent(
  previousHash: string,
  body: AuditBody,
): Promise<{ beforeHash: string; afterHash: string }> {
  const afterHash = await sha256Hex(`${previousHash}\n${canonicalAuditBody(body)}`);
  return { beforeHash: previousHash, afterHash };
}

/**
 * Recomputes a chain from genesis.
 *
 * @param sessionId - Session the events claim to belong to.
 * @param events - Events in append order, oldest first.
 * @returns `{ ok: true }` or the first index that does not match.
 * Side effects: none.
 */
export async function verifyAuditChain(
  sessionId: string,
  events: readonly LinkedAuditEvent[],
): Promise<{ ok: true } | { ok: false; index: number; reason: "before_hash" | "after_hash" }> {
  let previous = await auditGenesis(sessionId);
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event === undefined || event.beforeHash !== previous) {
      return { ok: false, index, reason: "before_hash" };
    }
    const linked = await linkAuditEvent(previous, event);
    if (event.afterHash !== linked.afterHash) {
      return { ok: false, index, reason: "after_hash" };
    }
    previous = event.afterHash;
  }
  return { ok: true };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    const sorted: Record<string, unknown> = {};
    for (const [key, item] of entries) sorted[key] = canonicalize(item);
    return sorted;
  }
  return value;
}
