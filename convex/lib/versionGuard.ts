/**
 * @module
 * Compare-and-swap for `demoSessions.snapshotVersion`.
 * The mutation that calls this must be the only writer of the counter.
 * A mismatch does not change balances. The caller appends a denial audit row.
 */

/** Result of comparing the stored counter to the caller's expected value. */
export type VersionCheck =
  | { ok: true; version: number }
  | { ok: false; code: "STALE_VERSION"; current: number; expected: number };

/**
 * Accepts a write only when the expected snapshot counter equals the stored one.
 * Non-integers and negative numbers are stale, not a second error code.
 *
 * @param current - `demoSessions.snapshotVersion`.
 * @param expected - `expectedSnapshotVersion` from the caller.
 * @returns The matching version, or a stale result. Does not increment.
 * Side effects: none.
 */
export function compareSnapshotVersion(current: number, expected: number): VersionCheck {
  if (
    !Number.isSafeInteger(current) ||
    !Number.isSafeInteger(expected) ||
    current < 0 ||
    expected < 0 ||
    current !== expected
  ) {
    return { ok: false, code: "STALE_VERSION", current, expected };
  }
  return { ok: true, version: current };
}

/**
 * Next counter after an accepted reset, scenario, or invalidation.
 *
 * @param current - Stored counter. Must already have passed {@link compareSnapshotVersion}.
 * @returns `current + 1`.
 * Side effects: none.
 */
export function nextSnapshotVersion(current: number): number {
  return current + 1;
}
