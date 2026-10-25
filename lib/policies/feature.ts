/**
 * @module
 * Operator switch for portfolio guardrails.
 *
 * Empty policies are already a no-op inside the finance engine. This flag turns
 * the feature off even when rows exist: the handler passes an empty list and
 * refuses policy mutations. Default is on so a missing variable does not hide
 * a restriction the person already confirmed.
 */

/**
 * Whether confirmed asset restrictions are enforced.
 *
 * @returns False only when `LIQUIDITY_ENABLE_ASSET_POLICIES` is the string `false`.
 *   Any other value, including empty, is on. The value is not a secret.
 * Side effects: reads the process environment.
 */
export function assetPoliciesEnabled(): boolean {
  return process.env.LIQUIDITY_ENABLE_ASSET_POLICIES !== "false";
}

/** Drafts expire after one day. Confirming an older draft is refused. */
export const POLICY_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Expiry instant for a new draft.
 *
 * @param nowMs - Server clock in milliseconds. The caller supplies it.
 * @returns An ISO-8601 UTC timestamp `POLICY_DRAFT_TTL_MS` later.
 * Side effects: none.
 */
export function policyDraftExpiresAt(nowMs: number): string {
  return new Date(nowMs + POLICY_DRAFT_TTL_MS).toISOString();
}
