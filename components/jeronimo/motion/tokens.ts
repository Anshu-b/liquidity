/**
 * @module
 * Motion language for the Jeronimo surface.
 *
 * The number tween uses `MOTION.countMs` from the shared demo timing.
 * Path, morph, and reveal durations are the SVG timings that `MOTION` does not define.
 * Durations below are seconds except the reveal schedule, which is milliseconds.
 * Nothing here computes money. Reduced motion collapses every duration to zero.
 */

import { MOTION } from "@/components/motion/timing";

/** Shared easing. No overshoot, so a figure never settles past the engine value. */
export const EASING = {
  /** Ease-out used by the landing hero. */
  out: [0.22, 1, 0.36, 1] as [number, number, number, number],
  in: [0.4, 0, 1, 1] as [number, number, number, number],
};

/** Seconds. The number tween is `MOTION.countMs`. Path draw and chart morph stay under a second. */
export const DURATION = {
  fast: 0.18,
  number: MOTION.countMs / 1000,
  path: 0.55,
  morph: 0.5,
} as const;

/** Candidate reveal. The whole sequence stays under 1.5 seconds. */
export const REVEAL = {
  /** Preferred gap between candidates, in milliseconds. */
  stepMs: 150,
  /** Cap on the stagger plus the final emphasis, in milliseconds. */
  budgetMs: 1400,
  /** Quiet emphasis after the last candidate appears, in milliseconds. */
  emphasisMs: 200,
} as const;

/**
 * Shared-element id for the winning candidate.
 * The recommendation card mounts `layoutId` with this value inside `JeronimoLayoutGroup`.
 */
export const RECOMMENDATION_LAYOUT_ID = "jeronimo-recommendation";

/**
 * Collapses a duration when the user prefers reduced motion.
 *
 * @param reduced - True when `prefers-reduced-motion: reduce` matches.
 * @param seconds - Duration in seconds.
 * @returns `0` when reduced, otherwise `seconds`.
 * Side effects: none.
 */
export function motionSeconds(reduced: boolean, seconds: number): number {
  if (reduced) return 0;
  return seconds;
}

/**
 * Stagger for revealing the engine's real candidates. There is no loading beat.
 *
 * @param count - Number of published candidates.
 * @returns Per-index delays and the time the last emphasis finishes, in milliseconds. The total is under 1.5 seconds.
 * Side effects: none.
 */
export function revealSchedule(count: number): {
  stepMs: number;
  totalMs: number;
  delaysMs: number[];
} {
  if (count <= 0) return { stepMs: 0, totalMs: 0, delaysMs: [] };
  const gaps = Math.max(count - 1, 1);
  const room = REVEAL.budgetMs - REVEAL.emphasisMs;
  const stepMs = count === 1 ? 0 : Math.min(REVEAL.stepMs, Math.floor(room / gaps));
  const delaysMs = Array.from({ length: count }, (_, index) => stepMs * index);
  const lastDelay = delaysMs[count - 1] ?? 0;
  return { stepMs, totalMs: lastDelay + REVEAL.emphasisMs, delaysMs };
}
