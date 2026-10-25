/**
 * Presentation of a purchase-impact response.
 * Safe-to-spend cents are copied from `result.safeToSpend`. This file does not
 * project cash and does not treat the lowest forecast balance as that figure.
 */
import type { PurchaseImpactResult } from "../../../lib/contracts/extension";
import { formatCents } from "../extract/money";

/** Exact sentence the popup shows beside every preview. */
export const PREVIEW_DISCLAIMER = "Hypothetical preview — no money moved or purchase placed.";

const VERDICT: Record<PurchaseImpactResult["affordability"], string> = {
  covered: "Covered under these assumptions",
  tradeoffs: "Tradeoffs — existing payments stay in the picture",
  not_safely_funded: "Not safely funded",
  insufficient_data: "Not enough information",
};

const REASON_LABELS: Record<string, string> = {
  amount_needs_confirmation: "The amount needs confirmation.",
  tax_and_shipping_unknown: "Tax and shipping are unknown. None were added.",
  tax_and_shipping_excluded: "Tax and shipping are not included.",
  hypothetical_plan_is_conditional:
    "The hypothetical plan depends on money that is not confirmed yet.",
  payment_method_required: "Choose checking or a credit card. Nothing was applied yet.",
  card_available_credit_unknown:
    "Available credit is not on file, so this preview cannot say whether the card can cover this purchase.",
  card_available_credit_insufficient: "Available credit is not enough for this purchase.",
  card_due_date_unknown: "The card has no due date on file.",
  card_payable_outside_horizon: "The card payment falls outside this forecast.",
  grace_period_unknown: "No grace period is on file, so none was invented.",
  credit_card_missing: "No credit card is on this workspace.",
  checking_account_missing: "No checking account is on this workspace.",
  forecast_truncated: "The forecast was shortened to the rows this preview can show.",
  borrowing_apr_not_configured: "No APR was on file, so none was invented.",
};

/** One day of protected cash, before the purchase and with it. Cents are integers. */
export interface TimelinePoint {
  date: string;
  beforeCents: number;
  afterCents: number;
}

/** Which safe-to-spend sentences the result card should use. */
export type SafeToSpendMode = "debit" | "card" | "unspecified";

/** Fields the result card renders. Dollars stay in cents until `formatCents`, except reason text. */
export interface ImpactViewModel {
  verdict: string;
  /** Badge color. A negative debit uses the shortfall tone even when affordability was `tradeoffs`. */
  verdictTone: PurchaseImpactResult["affordability"];
  disclaimer: string;
  safeBeforeCents: number | null;
  safeAfterCents: number | null;
  safeToSpendMode: SafeToSpendMode;
  /** Plain sentence under the figures. It is not a second balance. */
  safeNote: string;
  /** Card timing and credit sentences. Empty for a debit. */
  details: string[];
  /** Incremental funding and the shortfall date, in words. Not a second balance. */
  fundingNote: string;
  reasons: string[];
  assumptions: { id: string; label: string }[];
  timeline: TimelinePoint[];
}

/**
 * Turns a machine reason or an engine sentence into popup copy.
 *
 * @param text - A warning code, a rejection code, or a sentence that may contain `16500 cents`.
 * @returns Plain English. Integer cent amounts become `$165.00`. Unknown codes become words, not a second calculation.
 * Side effects: none.
 */
export function presentReason(text: string): string {
  const known = REASON_LABELS[text];
  const base = known ?? (/^[a-z0-9_]+$/.test(text) ? sentenceFromCode(text) : text);
  return base
    .replace(/(-?\d+) cents\b/g, (_, digits: string) => formatCents(Number(digits)))
    .replace(/\ba item\b/g, "an item");
}

/**
 * Selects the verdict, safe-to-spend pair, reasons, and timeline points.
 *
 * @param result - Parsed `PurchaseImpactResult`. `safeToSpend` is the evaluator's pair, not the forecast minimum.
 * @returns Display fields. A negative `afterCents` on a debit uses the shortfall verdict.
 *   Card mode does not reuse a debit gap. A missing series is an empty timeline, not a guessed balance.
 * @throws Never.
 * Side effects: none.
 */
export function viewPurchaseImpact(result: PurchaseImpactResult): ImpactViewModel {
  const afterByDate = new Map(
    result.withPurchaseForecast.map((point) => [point.date, point.protectedClosingCents]),
  );
  const timeline: TimelinePoint[] = [];
  for (const point of result.baselineForecast) {
    const afterCents = afterByDate.get(point.date);
    if (afterCents === undefined) continue;
    timeline.push({
      date: point.date,
      beforeCents: point.protectedClosingCents,
      afterCents,
    });
  }
  const mode = spendMode(result);
  const before = result.safeToSpend.beforeCents;
  const after = result.safeToSpend.afterCents;
  const shortfall = mode === "debit" && after !== null && after < 0;
  const reasons = unique(
    [
      ...result.rejectionReasons,
      ...result.warningCodes,
      ...result.candidateSummaries.map((row) => row.title),
    ].map(presentReason),
  );
  return {
    verdict: shortfall ? "This purchase would cause a shortfall" : VERDICT[result.affordability],
    verdictTone: shortfall ? "not_safely_funded" : result.affordability,
    disclaimer: PREVIEW_DISCLAIMER,
    safeBeforeCents: before,
    safeAfterCents: after,
    safeToSpendMode: mode,
    safeNote: safeNote(mode, before, after),
    details: cardDetails(result, mode),
    fundingNote: describeFunding(result),
    reasons,
    assumptions: result.assumptions
      .map((item) => ({ id: item.id, label: presentReason(item.label) }))
      .filter((item) => !reasons.includes(item.label)),
    timeline,
  };
}

/**
 * Explains extra funding and the shortfall date next to safe to spend.
 *
 * `incrementalFundingNeededCents` is the extra non-checking funding the plan would move.
 * `firstPotentialShortfallOn` is the unfunded with-purchase lane, not the safe-to-spend figure.
 * A funded baseline that still clears that day is described as an unfunded gap. A baseline that is
 * already under water uses that earlier date. This function does not project cash.
 *
 * @param result - Parsed `PurchaseImpactResult`. Cents and dates are the evaluator's.
 * @returns One or two sentences. A null funding figure with no date stays "not calculated".
 * Side effects: none.
 */
export function describeFunding(result: PurchaseImpactResult): string {
  const extra = result.incrementalFundingNeededCents;
  const date = result.firstPotentialShortfallOn;
  if (extra === null && !date) return "Additional funding: not calculated.";
  if (extra === null && date) {
    return `Without new funding, checking first goes under its floor on ${formatMonthDay(date)}.`;
  }
  if (extra === 0 && !date) return "No additional funding beyond the current plan.";
  if (extra === 0 && date) {
    return `No additional funding beyond the current plan. Without new funding, checking first goes under its floor on ${formatMonthDay(date)}.`;
  }
  if (extra === null) return "Additional funding: not calculated.";
  const amount = formatCents(extra);
  const when = date ? formatMonthDay(date) : null;
  const prior = date ? baselineShortOnOrBefore(result.baselineForecast, date) : null;
  const debit = result.immediate.debitCashDeltaCents;
  const covered =
    debit !== undefined &&
    extra === -debit &&
    extra > 0 &&
    result.safeToSpend.afterCents !== null &&
    result.safeToSpend.afterCents >= 0;
  if (prior && extra > 0) {
    return `Your forecast is already short on ${formatMonthDay(prior)}; this purchase adds ${amount} to the gap.`;
  }
  if (covered && when && date && fundedDayHolds(result, date)) {
    return `The unfunded forecast is short on ${when}; this purchase adds ${amount} to that gap. Protected safe to spend above still covers this debit.`;
  }
  if (when && extra > 0) {
    return `Additional funding could be needed on ${when}: this purchase adds ${amount} to the funding the current plan already uses.`;
  }
  if (when && extra < 0) {
    return `This purchase lowers other funding by ${formatCents(Math.abs(extra))}. Without new funding, checking first goes under its floor on ${when}.`;
  }
  if (extra > 0) {
    return `Additional funding could be needed: this purchase adds ${amount} to the funding the current plan already uses.`;
  }
  return `Additional funding change: ${amount}.`;
}

function baselineShortOnOrBefore(
  days: PurchaseImpactResult["baselineForecast"],
  date: string,
): string | null {
  for (const day of days) {
    if (day.date > date) break;
    if (day.protectedClosingCents < 0 || day.policyBreaches.length > 0) return day.date;
  }
  return null;
}

function fundedDayHolds(result: PurchaseImpactResult, date: string): boolean {
  const day = result.baselineForecast.find((row) => row.date === date);
  if (!day) return false;
  return day.protectedClosingCents >= 0 && day.policyBreaches.length === 0;
}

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

function formatMonthDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match?.[2] || !match[3]) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  if (!month || day < 1) return iso;
  return `${month} ${day}`;
}

function spendMode(result: PurchaseImpactResult): SafeToSpendMode {
  if (result.immediate.debitCashDeltaCents !== undefined) return "debit";
  const codes = new Set([...result.rejectionReasons, ...result.warningCodes]);
  if (codes.has("payment_method_required")) return "unspecified";
  return "card";
}

function safeNote(mode: SafeToSpendMode, before: number | null, after: number | null): string {
  if (before === null && after === null) {
    return "Safe to spend was not computed. Verified checking data is missing.";
  }
  if (mode === "debit" && after !== null && after < 0) {
    return "A negative amount is how far this debit exceeds protected safe to spend. It is not a forecast balance.";
  }
  if (mode === "card") {
    return "Checking is unchanged today. This figure is protected safe to spend, not the lowest forecast balance.";
  }
  return "Protected safe to spend from the server. It is not the lowest forecast balance.";
}

function cardDetails(result: PurchaseImpactResult, mode: SafeToSpendMode): string[] {
  if (mode !== "card") return [];
  const lines: string[] = [];
  const codes = new Set([...result.warningCodes, ...result.rejectionReasons]);
  if (
    !codes.has("card_available_credit_unknown") &&
    result.immediate.cardAvailableCreditDeltaCents === undefined
  ) {
    lines.push(
      "Available credit is not on file, so this preview cannot say whether the card can cover this purchase.",
    );
  }
  if (result.paymentTiming.nextStatementDueCents !== undefined) {
    lines.push(
      `The issued statement stays ${formatCents(result.paymentTiming.nextStatementDueCents)}. This purchase is not added to it.`,
    );
  }
  if (result.paymentTiming.projectedPurchasePayableOn) {
    lines.push(
      `The card purchase is payable ${result.paymentTiming.projectedPurchasePayableOn} (${result.paymentTiming.timingConfidence}).`,
    );
  } else {
    lines.push("No due date is on file for this card.");
  }
  return unique(lines);
}

function sentenceFromCode(code: string): string {
  const words = code.replace(/_/g, " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}
