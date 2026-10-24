/**
 * @module
 * Stable fixture identifiers for the local demo.
 *
 * These are not provider request ids, not Convex document ids, and not hashes
 * of a bank payload. The activity trail and `/how-built` quote the same strings
 * so a reader can match them. Agent E replaces the whole screen model; these
 * ids do not need to survive that swap.
 */

/** Local demo session label. Not a cookie secret and not a Convex id. */
export const FIXTURE_SESSION_ID = "fixture-session";

/** Plan ids composed from the Alex oracle, one per published funding identity. */
export const ALEX_PLAN_V1_ID = "alex-plan-v1-ontime";
export const ALEX_PLAN_V2_ID = "alex-plan-v2-payroll-delayed";

/** Work-item ids. Amounts come from the oracle at render time, not from these strings. */
export const ALEX_TOP_UP_ID = "alex-wi-early-top-up";
export const ALEX_AFTER_PAYCHECK_ID = "alex-wi-after-paycheck";
export const ALEX_CARD_UTILITIES_ID = "alex-wi-card-utilities";

/**
 * Plan §3.3 names a $1,200 unexpected expense as a stress control.
 * The Alex oracle does not publish a recomputed funding total for it.
 * Injecting the event invalidates the plan. It does not invent a new cost.
 */
export const EMERGENCY_EXPENSE_CENTS = 120_000;

/** Demo clock origin. Scenario time, not the viewer's wall clock. */
export const SCENARIO_CLOCK_ORIGIN_MS = Date.UTC(2026, 9, 24, 19, 42, 0);

/**
 * Short deterministic fingerprint of fixture parts.
 *
 * @param parts - Stable strings such as a plan id and a cent total.
 * @returns A `fix_` prefixed hex token. It is not a cryptographic signature.
 * Side effects: none.
 */
export function fixtureFingerprint(parts: readonly string[]): string {
  let hash = 5381;
  const text = parts.join("|");
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash, 33) ^ text.charCodeAt(index);
  }
  return `fix_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Scenario timestamp `minutes` after the demo clock origin.
 *
 * @param minutes - Whole minutes after 2026-10-24 19:42 UTC.
 * @returns An ISO-8601 string with a `Z` offset.
 * Side effects: none.
 */
export function scenarioTimestamp(minutes: number): string {
  return new Date(SCENARIO_CLOCK_ORIGIN_MS + minutes * 60_000).toISOString();
}
