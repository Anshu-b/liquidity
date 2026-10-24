/**
 * @module
 * Session lifetime. Anonymous demos last 24 hours, matching `DEMO_SESSION_TTL_MS`
 * in `lib/auth/demoSession.ts`. This folder does not import `lib/auth`.
 */

/** Anonymous demo lifetime, in milliseconds. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/** How many resets one session may perform in {@link RESET_WINDOW_MS}. */
export const RESET_MAX_IN_WINDOW = 5;

/** Rolling window for {@link RESET_MAX_IN_WINDOW}, in milliseconds. */
export const RESET_WINDOW_MS = 60_000;

/**
 * Formats a millisecond instant as an ISO-8601 UTC string.
 *
 * @param epochMs - Milliseconds since the Unix epoch.
 * @returns A `Z` timestamp. Suitable for `isoDateTimeSchema`.
 * Side effects: none.
 */
export function isoFromMs(epochMs: number): string {
  return new Date(epochMs).toISOString();
}

/**
 * Reports whether an expiry timestamp is missing or no longer in the future.
 *
 * @param expiresAt - ISO timestamp stored on the session.
 * @param nowMs - Server clock, milliseconds.
 * @returns True when the session must not be used.
 * Side effects: none.
 */
export function isExpired(expiresAt: string, nowMs: number): boolean {
  const parsed = Date.parse(expiresAt);
  return Number.isNaN(parsed) || parsed <= nowMs;
}

/**
 * Counts resets that fall inside the rolling window.
 *
 * @param resetAtMs - Timestamps of earlier `session_reset` history rows.
 * @param nowMs - Server clock.
 * @returns True when another reset must be refused.
 * Side effects: none.
 */
export function resetRateLimited(resetAtMs: readonly number[], nowMs: number): boolean {
  let recent = 0;
  for (const stamp of resetAtMs) {
    const age = nowMs - stamp;
    if (age >= 0 && age < RESET_WINDOW_MS) recent += 1;
  }
  return recent >= RESET_MAX_IN_WINDOW;
}
