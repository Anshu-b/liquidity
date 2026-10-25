/**
 * @module
 * Local playback of an activity page that was already fetched.
 * Stepping, pausing, and restarting do not call the network.
 */

/**
 * Advances a replay cursor.
 *
 * @param length - How many recorded events are loaded.
 * @param index - The last revealed index, or -1 before the first event.
 * @returns The next index, never past the last event. `-1` when there is nothing to play.
 * Side effects: none.
 */
export function nextReplayIndex(length: number, index: number): number {
  if (length <= 0) return -1;
  if (index < -1) return -1;
  return Math.min(index + 1, length - 1);
}

/**
 * Events visible at a replay index.
 *
 * @param events - Recorded rows, oldest first.
 * @param index - Last revealed index. Negative shows nothing.
 * @returns A prefix of `events`. The input array is not modified.
 * Side effects: none.
 */
export function visibleReplayEvents<T>(events: readonly T[], index: number): readonly T[] {
  if (index < 0) return [];
  return events.slice(0, Math.min(events.length, index + 1));
}

/**
 * @returns True when the viewer asked for reduced motion.
 * Side effects: reads `matchMedia` when `window` exists.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
