/**
 * @module
 * Illustrative tax rates for pages that cannot import the finance engine.
 *
 * The numbers are read from `DEFAULT_COST_ASSUMPTIONS` when the page renders.
 * They are not copied into the FAQ string as literals.
 */
import { DEFAULT_COST_ASSUMPTIONS } from "@/lib/finance/assumptions";

/** Rates and the holding-period threshold, formatted for a sentence. */
export interface IllustrativeTaxFacts {
  /** Percent label derived from the short-term rate. `0.22` becomes `"22"`. */
  shortTermPercent: string;
  /** Percent label derived from the long-term rate. `0.15` becomes `"15"`. */
  longTermPercent: string;
  /** Calendar days that must be exceeded before a gain is long-term. */
  holdingDays: number;
}

/**
 * Reads the illustrative federal rates at render.
 *
 * @returns Percent labels and the holding-period day count from the engine defaults.
 * Side effects: none.
 */
export function illustrativeTaxFacts(): IllustrativeTaxFacts {
  return {
    shortTermPercent: percentLabel(DEFAULT_COST_ASSUMPTIONS.shortTermCapitalGainsRate),
    longTermPercent: percentLabel(DEFAULT_COST_ASSUMPTIONS.longTermCapitalGainsRate),
    holdingDays: DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays,
  };
}

/**
 * The FAQ answer. Losses offset gains only inside one holding-period bucket.
 *
 * @param facts - Rates from `illustrativeTaxFacts`.
 * @returns The sentence. It does not say that tax is skipped.
 * Side effects: none.
 */
export function taxAdviceAnswer(facts: IllustrativeTaxFacts): string {
  return `No. Liquidity estimates illustrative federal capital-gains tax on simulated sales (short-term at ${facts.shortTermPercent}%, long-term at ${facts.longTermPercent}%, held over ${facts.holdingDays} days, losses offset gains in the same holding-period bucket, no refund for a net loss) and shows it in each option's cost and after-tax cash. It is not tax advice and ignores state tax, wash sales, and your bracket.`;
}

function percentLabel(rate: number): string {
  const scaled = Math.round(rate * 10_000) / 100;
  return Number.isInteger(scaled) ? String(scaled) : String(scaled);
}
