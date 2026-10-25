/**
 * @module
 * Shared timing for the demo motion layer.
 *
 * Durations stay under a second so the nine-step presenter path still fits in
 * two minutes. These numbers are presentation only. They do not change a plan.
 */

/** Milliseconds. Count-up, stagger, shake, and the approval flash. */
export const MOTION = {
  countMs: 680,
  staggerMs: 60,
  shakeMs: 420,
  approveMs: 900,
} as const;

/** Tone a count-up uses while the figure is moving. */
export type CountTone = "ink" | "forest" | "copper";

/**
 * Picks a tone from the direction of a cent change.
 *
 * @param previous - Last published cents, or null on the first paint.
 * @param next - The engine figure the screen is moving toward, in cents.
 * @returns `copper` when the figure rises, `forest` when it falls, otherwise `ink`.
 * Side effects: none.
 */
export function countTone(previous: number | null, next: number): CountTone {
  if (previous === null || previous === next) return "ink";
  return next > previous ? "copper" : "forest";
}
