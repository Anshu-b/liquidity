/**
 * @module
 * Display formatting for the Jeronimo surface.
 *
 * Dates are split from `YYYY-MM-DD` so a local timezone cannot move the day.
 * Money goes through `formatUsd`. These helpers do not round a rate or invent a cost.
 */
import { cents, formatUsd } from "@/lib/contracts";
import type { FundingAnalysisCost, FundingFlowPhase } from "@/lib/contracts/fundingAnalysis";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats a scenario date for a label.
 *
 * @param isoDate - `YYYY-MM-DD`. Any other string is returned unchanged.
 * @returns A short date such as `Nov 18`, with no time and no timezone shift.
 * Side effects: none.
 */
export function formatScenarioDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return isoDate;
  return `${month} ${Number(match[3])}`;
}

/**
 * Formats integer cents as USD.
 *
 * @param amountCents - Integer cents. `240000` is `$2,400.00`.
 * @returns The formatted dollar string.
 * @throws If `amountCents` is not a safe integer.
 * Side effects: none.
 */
export function formatCents(amountCents: number): string {
  return formatUsd(cents(amountCents));
}

/**
 * Formats integer cents, dropping a trailing `.00`.
 *
 * @param amountCents - Integer cents. `45000` is `$450`. `19499` is `$194.99`.
 * @returns The dollar string. Whole dollars omit cents. A remainder keeps cents.
 * @throws If `amountCents` is not a safe integer.
 * Side effects: none.
 */
export function formatDisplayCents(amountCents: number): string {
  const text = formatCents(amountCents);
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}

/**
 * Names a phase in plain language.
 *
 * @param phase - `checkout` or `later`.
 * @param isoDate - Scenario date for a later movement.
 * @returns `At checkout`, or `Later · Nov 18`. Later copy never says the movement is at checkout.
 * Side effects: none.
 */
export function phaseLabel(phase: FundingFlowPhase, isoDate: string): string {
  if (phase === "checkout") return "At checkout";
  return `Later · ${formatScenarioDate(isoDate)}`;
}

/**
 * Names when a movement happens so the word matches the date.
 *
 * @param phase - `checkout` or `later`.
 * @param isoDate - The published movement date, `YYYY-MM-DD`.
 * @param asOfDate - The analysis date, `YYYY-MM-DD`. Compared as text, with no timezone shift.
 * @returns `At checkout` for checkout. `On Oct 24` when a later movement is on or before
 *   `asOfDate`, because that date is not later than the scenario. `Later · Nov 18` when the
 *   movement date is after `asOfDate`.
 * Side effects: none.
 */
export function movementWhen(phase: FundingFlowPhase, isoDate: string, asOfDate: string): string {
  if (phase === "checkout") return "At checkout";
  if (isoDate <= asOfDate) return `On ${formatScenarioDate(isoDate)}`;
  return `Later · ${formatScenarioDate(isoDate)}`;
}

/** One published cost line ready to print. */
export interface PublishedCostLine {
  label: string;
  /** Integer cents from the candidate cost object. */
  amountCents: number;
}

/**
 * Lists the cost lines the engine published.
 *
 * @param costs - The candidate cost object. Totals are not recomputed.
 * @returns Non-zero tax legs, combined tax when the split is absent, and non-zero interest, fees, and yield.
 * A null total is omitted; callers show `totalUnavailableReason` instead.
 * Side effects: none.
 */
export function publishedCostLines(costs: FundingAnalysisCost): PublishedCostLine[] {
  const lines: PublishedCostLine[] = [];
  if (costs.shortTermTaxCents !== null && costs.shortTermTaxCents !== 0) {
    lines.push({ label: "Short-term capital gains", amountCents: costs.shortTermTaxCents });
  }
  if (costs.longTermTaxCents !== null && costs.longTermTaxCents !== 0) {
    lines.push({ label: "Long-term capital gains", amountCents: costs.longTermTaxCents });
  }
  if (
    costs.combinedTaxCents !== null &&
    costs.shortTermTaxCents === null &&
    costs.longTermTaxCents === null
  ) {
    lines.push({ label: "Capital gains tax", amountCents: costs.combinedTaxCents });
  }
  if (costs.interestCents !== 0)
    lines.push({ label: "Interest", amountCents: costs.interestCents });
  if (costs.feesCents !== 0) lines.push({ label: "Fees", amountCents: costs.feesCents });
  if (costs.forgoneYieldCents !== 0) {
    lines.push({ label: "Forgone savings yield", amountCents: costs.forgoneYieldCents });
  }
  return lines;
}
