/**
 * @module
 * Reveals the published candidates. Rejected rows keep their engine sentences.
 * The recommended row is last. It is not a success pose unless the analysis is feasible.
 */
"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import type { FundingAnalysis, FundingAnalysisCandidate } from "@/lib/contracts/fundingAnalysis";
import { Shake } from "@/components/motion/Shake";
import { sequenceOrder } from "@/components/jeronimo/analysis/order";
import { formatCents } from "@/components/jeronimo/motion/format";
import {
  DURATION,
  EASING,
  RECOMMENDATION_LAYOUT_ID,
  motionSeconds,
  revealSchedule,
} from "@/components/jeronimo/motion/tokens";
import { allowsSuccessEmphasis, withPlanPublished } from "@/components/jeronimo/motion/truth";
import { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";

/** Props for `AnalysisSequence`. */
export interface AnalysisSequenceProps {
  /** Engine result. Rows are not ranked again. */
  analysis: FundingAnalysis;
  /**
   * When false, every row is in its final state.
   * Reduced motion also skips the stagger and the rejection shake.
   */
  animate?: boolean;
  /** Called with the published candidate id when a row is chosen. */
  onSelect?: (candidateId: string) => void;
}

type RowEmphasis = "recommended" | "needs-approval" | "none";

/**
 * Emphasis for one row. Success is only `allowsSuccessEmphasis`.
 *
 * @param analysis - The published result.
 * @param candidate - The row being drawn.
 * @returns `needs-approval` for the feasible recommended plan that still needs a person.
 * Every other row, including an empty `withPlan`, is `none`.
 * Side effects: none.
 */
function rowEmphasis(analysis: FundingAnalysis, candidate: FundingAnalysisCandidate): RowEmphasis {
  if (allowsSuccessEmphasis(analysis, candidate)) return "recommended";
  if (
    analysis.status === "needs_approval" &&
    candidate.feasible &&
    analysis.recommendedCandidateId === candidate.id &&
    withPlanPublished(analysis)
  ) {
    return "needs-approval";
  }
  return "none";
}

/**
 * Staggers the real candidates. There is no loading beat.
 *
 * @param props - The published analysis and whether to stagger.
 * @returns An ordered list. Infeasible rows stay struck through with their published reasons.
 * Side effects: a short opacity and transform stagger unless motion is reduced. `onSelect` reports a click.
 */
export function AnalysisSequence({ analysis, animate = true, onSelect }: AnalysisSequenceProps) {
  const reduced = usePrefersReducedMotion();
  const instant = reduced || !animate;
  const ordered = useMemo(
    () => sequenceOrder(analysis.candidates, analysis.recommendedCandidateId),
    [analysis],
  );
  const schedule = revealSchedule(ordered.length);

  if (ordered.length === 0) {
    return (
      <p className="text-sm text-muted" data-testid="analysis-sequence">
        No candidates were published.
      </p>
    );
  }

  return (
    <ol aria-label="Funding candidates" className="space-y-3" data-testid="analysis-sequence">
      {ordered.map((candidate, index) => {
        const emphasis = rowEmphasis(analysis, candidate);
        const rejected = !candidate.feasible;
        const sharesLayout = emphasis !== "none";
        const total = candidate.costs.totalCents;
        return (
          <motion.li
            key={candidate.id}
            layoutId={sharesLayout ? RECOMMENDATION_LAYOUT_ID : undefined}
            data-candidate-id={candidate.id}
            data-emphasis={emphasis}
            data-rejected={rejected ? "true" : "false"}
            data-layout-id={sharesLayout ? RECOMMENDATION_LAYOUT_ID : undefined}
            className="list-none"
            initial={instant ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: motionSeconds(instant, DURATION.fast),
              delay: instant ? 0 : (schedule.delaysMs[index] ?? 0) / 1000,
              ease: EASING.out,
            }}
          >
            <Shake active={rejected && !instant} className="rounded-2xl">
              <button
                type="button"
                onClick={() => onSelect?.(candidate.id)}
                className={`w-full rounded-2xl border bg-surface px-4 py-3 text-left ${
                  emphasis === "recommended"
                    ? "border-forest"
                    : emphasis === "needs-approval"
                      ? "border-copper"
                      : "border-line"
                }`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h3
                    className={`text-sm font-medium ${rejected ? "text-muted line-through" : "text-ink"}`}
                  >
                    {candidate.label}
                  </h3>
                  <p className="font-mono text-sm tabular-nums text-ink">
                    {total === null ? "Not computed" : formatCents(total)}
                  </p>
                </div>
                {emphasis === "needs-approval" ? (
                  <p className="mt-1 text-sm text-copper">Needs approval</p>
                ) : null}
                {emphasis === "recommended" ? (
                  <p className="mt-1 text-sm text-forest">Recommended</p>
                ) : null}
                {total === null && candidate.costs.totalUnavailableReason ? (
                  <p className="mt-2 text-sm text-muted">
                    {candidate.costs.totalUnavailableReason}
                  </p>
                ) : null}
                {rejected && candidate.rejectionReasons.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {candidate.rejectionReasons.map((reason) => (
                      <li key={`${reason.code}:${reason.text}`} className="text-sm text-ink">
                        {reason.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </button>
            </Shake>
          </motion.li>
        );
      })}
    </ol>
  );
}
