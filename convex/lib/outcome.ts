/**
 * @module
 * Mutation results. Expected denials return this object instead of throwing,
 * so the audit insert in the same mutation commits.
 */

/** Error codes a Convex mutation returns to the Next handler. */
export const OUTCOME_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "STALE_VERSION",
  "STALE_SNAPSHOT",
  "INVALID_INPUT",
  "RATE_LIMITED",
  "POLICY_ASSET_PROTECTED",
  "POLICY_MIN_HOLDING",
  "POLICY_AMBIGUOUS_ASSET",
  "POLICY_CONFIRMATION_REQUIRED",
] as const;

/** See {@link OUTCOME_CODES}. */
export type OutcomeCode = (typeof OUTCOME_CODES)[number];

/** A denied mutation. `auditEventId` is set when a denial row was stored. */
export interface Denied {
  ok: false;
  code: OutcomeCode;
  message: string;
  auditEventId?: string;
}

/**
 * Builds a denial result.
 *
 * @param code - Stable code. The Next handler maps it to HTTP.
 * @param message - Safe sentence. Must not contain a token or a provider body.
 * @param auditEventId - Present when the denial was written to `auditEvents`.
 * @returns The object the mutation returns.
 * Side effects: none.
 */
export function deny(code: OutcomeCode, message: string, auditEventId?: string): Denied {
  if (auditEventId === undefined) return { ok: false, code, message };
  return { ok: false, code, message, auditEventId };
}
