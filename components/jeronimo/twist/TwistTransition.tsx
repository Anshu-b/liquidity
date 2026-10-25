/**
 * @module
 * Shows what changed between two published analyses.
 * A lower cost is a fall. An infeasible result does not land on a success pose.
 */
"use client";

import { motion } from "framer-motion";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { describeTwist } from "@/components/jeronimo/twist/compare";
import { DURATION, EASING, motionSeconds } from "@/components/jeronimo/motion/tokens";
import { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";

/** Props for `TwistTransition`. */
export interface TwistTransitionProps {
  /** The analysis that was on screen. */
  previous: FundingAnalysis;
  /** The analysis that just arrived. */
  next: FundingAnalysis;
  /**
   * When false, the next state is immediate.
   * Reduced motion also skips the fade. An infeasible next result never fades in as a success.
   */
  animate?: boolean;
}

/**
 * Published difference between two analyses.
 *
 * @param props - The previous and next results.
 * @returns The sentences from `describeTwist`. Infeasible copy does not say funded or worse.
 * Side effects: a short opacity fade unless motion is reduced or the next result is infeasible.
 */
export function TwistTransition({ previous, next, animate = true }: TwistTransitionProps) {
  const reduced = usePrefersReducedMotion();
  const summary = describeTwist(previous, next);
  const instant = reduced || !animate || summary.emphasis === "none";
  return (
    <motion.section
      data-testid="twist-transition"
      data-direction={summary.direction}
      data-emphasis={summary.emphasis}
      initial={instant ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: motionSeconds(instant, DURATION.fast), ease: EASING.out }}
      className="space-y-1"
    >
      {summary.sentences.map((sentence) => (
        <p key={sentence} className="text-sm text-ink">
          {sentence}
        </p>
      ))}
    </motion.section>
  );
}
