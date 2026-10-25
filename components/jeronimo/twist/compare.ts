/**
 * @module
 * Compares two published analyses for the twist.
 * The delta is a subtraction of published totals. It is not a new cost model.
 */
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { formatCents } from "@/components/jeronimo/motion/format";
import { plainSentence, plainTicker } from "@/components/jeronimo/state/plainCopy";
import {
  allowsSuccessEmphasis,
  resolveCandidate,
  withPlanPublished,
} from "@/components/jeronimo/motion/truth";

/** How the published total moved. A fall is not labeled as a worse outcome. */
export type CostDirection = "fell" | "rose" | "same" | "unavailable";

/** Emphasis for the next analysis. Infeasible never uses the success pose. */
export type TwistEmphasis = "recommended" | "needs-approval" | "none";

/** Published differences between two analyses. */
export interface TwistSummary {
  direction: CostDirection;
  /** Next total minus previous total, in cents. Null when either total was not published. */
  deltaCents: number | null;
  previousTotalCents: number | null;
  nextTotalCents: number | null;
  emphasis: TwistEmphasis;
  sentences: string[];
}

/**
 * Why a published tax fell to zero.
 *
 * @param previous - The candidate already on screen. Null skips the sentence.
 * @param next - The candidate that just arrived.
 * @returns A sentence when the previous tax was positive, the next tax is zero, and the
 *   engine published that a loss reduces the gain. The remainder is forgone yield when that
 *   yield is the whole next total. It does not recompute the tax.
 *   Null when the engine did not publish that note.
 * Side effects: none.
 */
function taxFellToZero(
  previous: ReturnType<typeof resolveCandidate>,
  next: ReturnType<typeof resolveCandidate>,
): string | null {
  if (!previous || !next) return null;
  if (previous.costs.combinedTaxCents === null || previous.costs.combinedTaxCents <= 0) return null;
  if (next.costs.combinedTaxCents !== 0) return null;
  const note = next.portfolioImpact.notes.find((line) => /loss reduces gain/i.test(line));
  if (!note) return null;
  const yieldCents = next.costs.forgoneYieldCents;
  const remainder =
    yieldCents > 0 && next.costs.totalCents === yieldCents
      ? ` The ${formatCents(yieldCents)} that remains is forgone savings yield.`
      : "";
  return `The tax is zero because a loss reduces the gain, and a loss does not create a refund.${remainder}`;
}

function soldKeys(analysis: FundingAnalysis): string[] {
  return [...(resolveCandidate(analysis)?.portfolioImpact.soldInstrumentKeys ?? [])];
}

function emphasisFor(analysis: FundingAnalysis): TwistEmphasis {
  const candidate = resolveCandidate(analysis);
  if (allowsSuccessEmphasis(analysis, candidate)) return "recommended";
  if (analysis.status === "needs_approval" && candidate?.feasible && withPlanPublished(analysis)) {
    return "needs-approval";
  }
  return "none";
}

/**
 * Describes the published change from one analysis to the next.
 *
 * @param previous - The analysis already on screen.
 * @param next - The analysis that just arrived.
 * @returns Direction, cent delta, emphasis, and sentences. An empty `withPlan` is infeasible.
 * A lower total says the cost fell. It does not say the outcome is worse or more expensive.
 * Side effects: none.
 */
export function describeTwist(previous: FundingAnalysis, next: FundingAnalysis): TwistSummary {
  const previousCandidate = resolveCandidate(previous);
  const nextCandidate = resolveCandidate(next);
  const previousTotalCents = previousCandidate?.costs.totalCents ?? null;
  const nextTotalCents = nextCandidate?.costs.totalCents ?? null;
  const deltaCents =
    previousTotalCents === null || nextTotalCents === null
      ? null
      : nextTotalCents - previousTotalCents;
  const direction: CostDirection =
    deltaCents === null
      ? "unavailable"
      : deltaCents < 0
        ? "fell"
        : deltaCents > 0
          ? "rose"
          : "same";
  const emphasis = emphasisFor(next);
  const blocked = next.status === "infeasible" || !withPlanPublished(next);
  const sentences: string[] = [];

  if (blocked) {
    sentences.push("No feasible funding strategy under these constraints.");
  } else if (emphasis === "needs-approval") {
    sentences.push("This plan needs approval before anything moves.");
  }

  if (previousTotalCents !== null && nextTotalCents !== null && !blocked) {
    if (direction === "fell") {
      sentences.push(
        `Cost fell from ${formatCents(previousTotalCents)} to ${formatCents(nextTotalCents)}.`,
      );
      const reason = taxFellToZero(previousCandidate, nextCandidate);
      if (reason) sentences.push(reason);
    } else if (direction === "rose") {
      sentences.push(
        `Cost rose from ${formatCents(previousTotalCents)} to ${formatCents(nextTotalCents)}.`,
      );
    } else {
      sentences.push(`Cost stayed ${formatCents(nextTotalCents)}.`);
    }
  } else if (nextTotalCents === null) {
    sentences.push("The next cost was not published.");
  }

  const beforeSold = new Set(soldKeys(previous));
  const afterSold = new Set(soldKeys(next));
  const dropped = [...beforeSold].filter((key) => !afterSold.has(key));
  const added = [...afterSold].filter((key) => !beforeSold.has(key));
  if (dropped.length > 0) {
    sentences.push(`No longer sold: ${dropped.map((key) => plainTicker(key)).join(", ")}.`);
  }
  if (added.length > 0) {
    sentences.push(`Now sold: ${added.map((key) => plainTicker(key)).join(", ")}.`);
  }

  const previousLocks = new Map(previous.nodes.map((node) => [node.id, node]));
  for (const node of next.nodes) {
    const prior = previousLocks.get(node.id);
    if (!prior || prior.locked === node.locked) continue;
    const name = plainTicker(node.label);
    sentences.push(node.locked ? `${name} is locked.` : `${name} is no longer locked.`);
  }

  if (blocked) {
    for (const candidate of next.candidates) {
      for (const reason of candidate.rejectionReasons) sentences.push(plainSentence(reason.text));
    }
  }

  return {
    direction: blocked ? "unavailable" : direction,
    deltaCents: blocked ? null : deltaCents,
    previousTotalCents,
    nextTotalCents,
    emphasis,
    sentences,
  };
}
