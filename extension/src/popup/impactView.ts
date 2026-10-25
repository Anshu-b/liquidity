/**
 * Presentation of a purchase-impact response.
 * Safe-to-spend cents are copied from `result.safeToSpend`. This file does not
 * project cash and does not treat the lowest forecast balance as that figure.
 * Decision sentences do not call a preview safe or funded unless the server
 * marked a non-conditional plan feasible.
 */
import {
  NO_FEASIBLE_STRATEGY,
  type StrategyComparison,
} from "../../../lib/contracts/explainability";
import type { PurchaseImpactResult } from "../../../lib/contracts/extension";
import type {
  FundingAnalysis,
  FundingAnalysisCandidate,
  FundingAnalysisStatus,
} from "../../../lib/contracts/fundingAnalysis";
import { formatCents } from "../extract/money";
import { type ImpactExtras, EMPTY_EXTRAS } from "./impactParse";

/** Exact sentence the popup shows beside every preview. */
export const PREVIEW_DISCLAIMER = "Hypothetical preview — no money moved or purchase placed.";

const VERDICT: Record<PurchaseImpactResult["affordability"], string> = {
  covered: "This fits",
  tradeoffs: "Existing bills still count",
  not_safely_funded: "Does not fit",
  insufficient_data: "Not enough information",
};

const AFFORD: Record<PurchaseImpactResult["affordability"], string> = {
  covered: "Yes. Under these assumptions, this purchase fits.",
  tradeoffs: "Not as a simple yes. Existing bills stay in the picture, and nothing has been paid.",
  not_safely_funded: "No. There is no feasible way to cover this under the current constraints.",
  insufficient_data: "Not enough information to say whether this fits.",
};

/** Words the decision block may use only when the server marked a plan feasible. */
const SETTLED_SUCCESS = /\b(safe|funded|approved)\b/i;

const REASON_LABELS: Record<string, string> = {
  amount_needs_confirmation: "The amount needs confirmation.",
  tax_and_shipping_unknown: "Tax and shipping are unknown. None were added.",
  tax_and_shipping_excluded: "Tax and shipping are not included.",
  hypothetical_plan_is_conditional: "The modeled plan depends on money that is not confirmed yet.",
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
  /** Short answer to "Can I afford this?". */
  verdict: string;
  /** Badge color. A negative debit uses the shortfall tone even when affordability was `tradeoffs`. */
  verdictTone: PurchaseImpactResult["affordability"];
  /** The same answer in a full sentence. */
  affordAnswer: string;
  /** How the person would pay the store. */
  checkoutLabel: string;
  /** Where the money eventually comes from. For a card, this is not the checkout method. */
  sourceOfFunds: string;
  /** Recommended way to pay, including the checkout versus later-bill distinction. */
  payAnswer: string;
  /** When checking or the card bill moves. */
  timingAnswer: string;
  disclaimer: string;
  safeBeforeCents: number | null;
  safeAfterCents: number | null;
  safeToSpendMode: SafeToSpendMode;
  /** Heading for the server figure. "Safe to spend" only when the server says a plan is feasible. */
  figureLabel: string;
  /** Plain sentence under the figures. It is not a second balance. */
  safeNote: string;
  /** Card timing and credit sentences. Empty for a debit. */
  details: string[];
  /** Incremental funding and the shortfall date, in words. Not a second balance. */
  fundingNote: string;
  reasons: string[];
  assumptions: { id: string; label: string }[];
  /** Other server options, in plain words. Empty when the body has no comparison. */
  alternatives: string[];
  /**
   * Translated infeasible candidates, such as a savings transfer that is still short.
   * Dollars are the engine's safe-to-spend gap. Empty when that gap was not returned.
   */
  candidateNotes: string[];
  /** Candidate labels that are not sentences. Hidden behind developer details. */
  developerNotes: string[];
  /** Bills already on the calendar. Dates are `Mon D`. Amounts are dollar strings. */
  bills: { id: string; line: string }[];
  /**
   * False when this preview is a debit shortfall or the engine marked the path infeasible.
   * The popup must not title a section "Recommended way to pay" in that case.
   */
  recommendPay: boolean;
  /**
   * True when the engine marked this path feasible and the debit does not exceed cash set aside.
   * An infeasible path is false. Unknown data is false.
   */
  feasiblePath: boolean;
  /** True when {@link recommendPay} is false because the engine cannot cover this path. */
  infeasible: boolean;
  /**
   * Plain-dollar gap from `safeToSpend.afterCents` or incremental funding.
   * Null when the engine did not return that figure.
   */
  whatItWouldTake: string | null;
  /**
   * Best feasible alternative the engine returned for an infeasible path.
   * Null when every returned candidate is infeasible.
   */
  betterOption: string | null;
  /** Modeled cost of {@link betterOption}, in cents. Null when the engine omitted a cost. */
  betterOptionCostCents: number | null;
  /** Feasible plan label from the engine. Null when this path is not feasible. */
  recommendedLabel: string | null;
  /** Modeled cost of {@link recommendedLabel}, in cents. Null when no cost was returned. */
  recommendedCostCents: number | null;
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
  const plan = /^Hypothetical plan is (\w+)$/i.exec(text);
  const base = known ?? (plan ? planSentence(plan[1] ?? "") : text);
  const words = /^[a-z0-9_]+$/.test(base) ? sentenceFromCode(base) : base;
  return words
    .replace(/(-?\d+) cents\b/g, (_, digits: string) => formatCents(Number(digits)))
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso: string) => formatPopupDate(iso))
    .replace(/\ba item\b/g, "an item");
}

/**
 * Joins the decision sentences. Evidence and the funding note are not included.
 *
 * @param view - Display fields from {@link viewPurchaseImpact}.
 * @returns The headline, the afford answer, the pay answer, and the timing answer.
 * Side effects: none.
 */
export function decisionText(view: ImpactViewModel): string {
  return openDecisionCopy(view);
}

/**
 * The decision block the popup shows before Evidence.
 *
 * @param view - Display fields from {@link viewPurchaseImpact}. Amounts are already dollar strings.
 * @returns Verdict, shortfall, and either a feasible recommendation or a better option.
 *   An infeasible view does not include "Recommended way to pay".
 *   Does not throw.
 * Side effects: none.
 */
export function openDecisionCopy(view: ImpactViewModel): string {
  const lines = [view.verdict, view.affordAnswer, view.whatItWouldTake, view.betterOption];
  if (view.recommendPay) {
    lines.push("Recommended way to pay", view.checkoutLabel, view.sourceOfFunds, view.payAnswer);
  }
  return lines.filter((line): line is string => Boolean(line)).join("\n");
}

/**
 * Evidence sentences, with dates already written as `Mon D` and amounts as dollars.
 *
 * @param view - Display fields from {@link viewPurchaseImpact}.
 * @returns Notes, bills, and candidate sentences. Does not throw.
 * Side effects: none.
 */
export function evidenceCopy(view: ImpactViewModel): string {
  return [
    view.safeNote,
    view.fundingNote,
    view.timingAnswer,
    ...view.candidateNotes,
    ...view.developerNotes,
    ...view.bills.map((bill) => bill.line),
    ...visibleNotes(view),
    ...view.timeline.map((point) => forecastPointLabel(point)),
  ].join("\n");
}

/**
 * Drops disclaimer and tax lines that the review card already shows.
 *
 * @param view - Display fields from {@link viewPurchaseImpact}.
 * @returns The notes worth listing under Evidence. Does not throw.
 * Side effects: none.
 */
export function visibleNotes(view: ImpactViewModel): string[] {
  return unique(
    [...view.reasons, ...view.assumptions.map((item) => item.label)].filter(
      (line) => !isRepeatedPreviewNote(line),
    ),
  );
}

/**
 * One forecast row for the collapsed list.
 *
 * @param point - Engine cents and an ISO date.
 * @returns `Mon D` plus dollar amounts. Does not throw. An unreadable date is left unchanged.
 * Side effects: none.
 */
export function forecastPointLabel(point: TimelinePoint): string {
  return `${formatPopupDate(point.date)}: before ${formatCents(point.beforeCents)}, after ${formatCents(point.afterCents)}`;
}

/**
 * True when a second purchase-impact call should compare the other checkout method.
 *
 * @param result - Parsed purchase-impact body. Cents stay integers.
 * @param extras - Adapter fields. Missing extras use the current body.
 * @returns True when this path is infeasible. A feasible path returns false. Does not throw.
 * Side effects: none.
 */
export function needsAlternatePreview(
  result: PurchaseImpactResult,
  extras: ImpactExtras = EMPTY_EXTRAS,
): boolean {
  return viewPurchaseImpact(result, extras).infeasible;
}

/**
 * Keeps a feasible other checkout when the selected path is infeasible.
 *
 * @param primary - View for the checkout the person selected.
 * @param alternate - View for the other checkout, or null when that call did not return a preview.
 * @returns The primary view. `betterOption` becomes the alternate when that path is feasible and
 *   its modeled cost is lower, or when the primary has no feasible alternative.
 *   An infeasible alternate is ignored. Does not throw.
 * Side effects: none.
 */
export function withAlternateOption(
  primary: ImpactViewModel,
  alternate: ImpactViewModel | null,
): ImpactViewModel {
  if (primary.recommendPay || !alternate?.feasiblePath) return primary;
  const option = alternateCheckoutOption(alternate);
  if (!option) return primary;
  if (
    primary.betterOption &&
    primary.betterOptionCostCents !== null &&
    (option.costCents === null || primary.betterOptionCostCents <= option.costCents)
  ) {
    return primary;
  }
  return {
    ...primary,
    betterOption: option.text,
    betterOptionCostCents: option.costCents,
  };
}

/**
 * True when the decision block says a preview is safe, funded, or approved.
 *
 * @param view - Display fields from {@link viewPurchaseImpact}.
 * @returns True when those words appear as whole words. "Unfunded" does not count.
 * Side effects: none.
 */
export function decisionClaimsSettledSuccess(view: ImpactViewModel): boolean {
  return SETTLED_SUCCESS.test(decisionText(view));
}

/**
 * Selects the verdict, safe-to-spend pair, reasons, and timeline points.
 *
 * @param result - Parsed `PurchaseImpactResult`. `safeToSpend` is the evaluator's pair, not the forecast minimum.
 * @param extras - Adapter fields. Omitted extras keep the current body. An infeasible comparison
 *   overrides a positive affordability sentence. It does not change the cents.
 * @returns Display fields. A negative `afterCents` on a debit uses the shortfall verdict.
 *   Card mode does not reuse a debit gap. A missing series is an empty timeline, not a guessed balance.
 *   Decision sentences omit "safe", "funded", and "approved" unless {@link allowsSuccessLanguage} is true
 *   and the words came from the server recommendation.
 * @throws Never.
 * Side effects: none.
 */
export function viewPurchaseImpact(
  result: PurchaseImpactResult,
  extras: ImpactExtras = EMPTY_EXTRAS,
): ImpactViewModel {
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
  const analysis = extras.fundingAnalysis;
  const blocked = analysis
    ? analysis.status === "infeasible"
    : extras.strategyComparison?.infeasible === true;
  const allowSuccess = analysis
    ? analysis.status === "feasible"
    : !shortfall && !blocked && allowsSuccessLanguage(result, extras);
  const reasons = unique(
    [
      ...result.rejectionReasons,
      ...result.warningCodes,
      ...result.candidateSummaries
        .filter((row) => isHypotheticalTitle(row.title))
        .map((row) => row.title),
    ].map(presentReason),
  );
  const infeasible = pathIsInfeasible(result, analysis, shortfall, blocked);
  const recommendPay = !infeasible;
  const feasiblePath =
    recommendPay &&
    (analysis ? analysis.status === "feasible" : allowsSuccessLanguage(result, extras));
  const afford = shortfall
    ? affordCopy(result, true, false)
    : analysis
      ? analysisAfford(analysis.status, false)
      : affordCopy(result, false, blocked);
  const payment = analysis
    ? paymentFromAnalysis(analysis, result, mode, recommendPay)
    : paymentCopy(result, mode, extras, allowSuccess && recommendPay);
  const shortfallCents = shortfall && after !== null ? Math.abs(after) : null;
  const noted = candidateNotesFor(result, analysis, shortfallCents);
  const better = pickBetterOption(analysis, result, extras, infeasible);
  const recommended = feasiblePath
    ? recommendedFacts(analysis, result, extras)
    : emptyRecommendation();
  const optionLines = analysis
    ? analysisAlternatives(analysis, shortfallCents, better?.id ?? null)
    : alternatives(extras.strategyComparison, allowSuccess);
  return {
    verdict: afford.verdict,
    verdictTone: afford.tone,
    affordAnswer: afford.answer,
    checkoutLabel: payment.checkoutLabel,
    sourceOfFunds: payment.sourceOfFunds,
    payAnswer: recommendPay
      ? payment.payAnswer
      : payment.payAnswer.replace(/Recommended way to pay: [^.]+\.?\s*/g, "").trim(),
    timingAnswer: analysis
      ? timingFromAnalysis(analysis, result, mode)
      : timingAnswer(result, mode),
    disclaimer: PREVIEW_DISCLAIMER,
    safeBeforeCents: before,
    safeAfterCents: after,
    safeToSpendMode: mode,
    figureLabel: allowSuccess && recommendPay ? "Safe to spend" : "Cash set aside for bills",
    safeNote: safeNote(mode, before, after, allowSuccess && recommendPay),
    details: cardDetails(result, mode),
    fundingNote: describeFunding(result),
    reasons,
    assumptions: result.assumptions
      .map((item) => ({ id: item.id, label: presentReason(item.label) }))
      .filter((item) => !reasons.includes(item.label)),
    alternatives: optionLines.filter((line) => !noted.notes.some((note) => line.includes(note))),
    candidateNotes: noted.notes,
    developerNotes: noted.developer,
    bills: result.existingObligations.map((item) => ({
      id: item.id,
      line: `${item.title} · ${formatCents(item.amountCents)} · ${formatPopupDate(item.dueDate)}`,
    })),
    recommendPay,
    feasiblePath,
    infeasible,
    whatItWouldTake: infeasible ? describeWhatItWouldTake(result, shortfall) : null,
    betterOption: better?.text ?? null,
    betterOptionCostCents: better?.costCents ?? null,
    recommendedLabel: recommended.label,
    recommendedCostCents: recommended.costCents,
    timeline,
  };
}

/**
 * True when the server marked a plan feasible and that plan is not conditional.
 *
 * @param result - Parsed purchase-impact body. `covered` counts only when no candidate title says conditional.
 * @param extras - A funding analysis counts only when its status is `feasible`. A strategy comparison with a recommended id counts. An infeasible comparison does not. `needs_approval` does not.
 * @returns True only for that feasible case. An empty candidate list is true only when affordability is `covered`.
 * Side effects: none.
 */
export function allowsSuccessLanguage(result: PurchaseImpactResult, extras: ImpactExtras): boolean {
  if (extras.fundingAnalysis) return extras.fundingAnalysis.status === "feasible";
  const comparison = extras.strategyComparison;
  if (comparison) return !comparison.infeasible && comparison.recommendedId !== null;
  const conditional = result.candidateSummaries.some((row) => /conditional/i.test(row.title));
  if (conditional) return false;
  if (result.candidateSummaries.some((row) => row.feasible)) return true;
  return result.affordability === "covered";
}

function pathIsInfeasible(
  result: PurchaseImpactResult,
  analysis: FundingAnalysis | null,
  shortfall: boolean,
  blocked: boolean,
): boolean {
  if (shortfall || blocked) return true;
  if (analysis) return analysis.status === "infeasible";
  if (result.affordability === "not_safely_funded") return true;
  return (
    result.candidateSummaries.length > 0 && result.candidateSummaries.every((row) => !row.feasible)
  );
}

function isHypotheticalTitle(title: string): boolean {
  return /^hypothetical plan is\b/i.test(title.trim());
}

function isRepeatedPreviewNote(text: string): boolean {
  return (
    /tax and shipping/i.test(text) ||
    /does not buy, transfer, or sell/i.test(text) ||
    /does not sell investments or transfer funds/i.test(text) ||
    /does not save a plan, approve a transfer, or move money/i.test(text) ||
    /does not move the money/i.test(text) ||
    /not feasible under the current constraints/i.test(text) ||
    /no money moved or purchase placed/i.test(text) ||
    /a feasible plan is on file/i.test(text)
  );
}

function describeWhatItWouldTake(result: PurchaseImpactResult, shortfall: boolean): string | null {
  const after = result.safeToSpend.afterCents;
  if (shortfall && after !== null && after < 0) {
    const amount = formatCents(Math.abs(after));
    const date = friendlyDate(
      result.paymentTiming.projectedPurchasePayableOn ??
        result.firstPotentialShortfallOn ??
        result.purchase.intendedPurchaseOn,
    );
    return date
      ? `You're ${amount} short of what you need for bills by ${date}.`
      : `You're ${amount} short of what you need for bills.`;
  }
  const extra = result.incrementalFundingNeededCents;
  if (extra !== null && extra > 0) {
    const amount = formatCents(extra);
    const date = friendlyDate(result.firstPotentialShortfallOn);
    return date ? `You would need ${amount} more by ${date}.` : `You would need ${amount} more.`;
  }
  return null;
}

function friendlyDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const formatted = formatPopupDate(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return null;
  return formatted;
}

function infeasibleCandidateSentence(title: string, shortfallCents: number | null): string | null {
  if (shortfallCents === null || shortfallCents <= 0) return null;
  const amount = formatCents(shortfallCents);
  const key = title.trim().toLowerCase().replace(/\.$/, "");
  if (key.includes("savings then checking")) {
    return `Moving savings into checking first would still leave you ${amount} short.`;
  }
  if (key.includes("checking then savings")) {
    return `Using checking before savings would still leave you ${amount} short.`;
  }
  if (key === "checking and savings") {
    return `Using checking and savings would still leave you ${amount} short.`;
  }
  return null;
}

function candidateNotesFor(
  result: PurchaseImpactResult,
  analysis: FundingAnalysis | null,
  shortfallCents: number | null,
): { notes: string[]; developer: string[] } {
  const notes: string[] = [];
  const developer: string[] = [];
  const seen = new Set<string>();
  const add = (title: string, feasible: boolean) => {
    if (isHypotheticalTitle(title)) return;
    const sentence = feasible ? null : infeasibleCandidateSentence(title, shortfallCents);
    if (sentence) {
      if (seen.has(sentence)) return;
      seen.add(sentence);
      notes.push(sentence);
      return;
    }
    if (feasible) return;
    const plain = presentReason(title);
    if (!plain || seen.has(plain) || isRepeatedPreviewNote(plain)) return;
    seen.add(plain);
    developer.push(plain);
  };
  for (const row of result.candidateSummaries) add(row.title, row.feasible);
  if (analysis) {
    for (const candidate of analysis.candidates) add(candidate.label, candidate.feasible);
  }
  return { notes, developer };
}

interface BetterOptionPick {
  id: string | null;
  text: string;
  costCents: number | null;
}

function pickBetterOption(
  analysis: FundingAnalysis | null,
  result: PurchaseImpactResult,
  extras: ImpactExtras,
  infeasible: boolean,
): BetterOptionPick | null {
  if (!infeasible) return null;
  if (analysis) {
    const feasible = analysis.candidates.filter((candidate) => candidate.feasible);
    const picked =
      feasible.find((candidate) => candidate.id === analysis.recommendedCandidateId) ??
      cheapest(feasible, (candidate) => candidate.costs.totalCents);
    if (picked) {
      return {
        id: picked.id,
        costCents: picked.costs.totalCents,
        text: describeOption(picked.label, picked.costs.totalCents, picked.checkoutMethod),
      };
    }
  }
  const comparison = extras.strategyComparison;
  if (comparison && !comparison.infeasible && comparison.eligible.length > 0) {
    const picked =
      comparison.eligible.find((row) => row.candidateId === comparison.recommendedId) ??
      cheapest(comparison.eligible, (row) => row.estimatedCostCents);
    if (picked) {
      return {
        id: picked.candidateId,
        costCents: picked.estimatedCostCents,
        text: describeOption(picked.label, picked.estimatedCostCents, null),
      };
    }
  }
  const rows = result.candidateSummaries.filter(
    (row) => row.feasible && !isHypotheticalTitle(row.title),
  );
  const picked = cheapest(rows, (row) => row.estimatedCostCents);
  if (!picked) return null;
  return {
    id: picked.id,
    costCents: picked.estimatedCostCents,
    text: describeOption(picked.title, picked.estimatedCostCents, null),
  };
}

function cheapest<T>(rows: readonly T[], costOf: (row: T) => number | null): T | null {
  if (rows.length === 0) return null;
  return (
    [...rows].sort((left, right) => {
      const leftCost = costOf(left);
      const rightCost = costOf(right);
      if (leftCost === null && rightCost === null) return 0;
      if (leftCost === null) return 1;
      if (rightCost === null) return -1;
      return leftCost - rightCost;
    })[0] ?? null
  );
}

function describeOption(
  label: string,
  costCents: number | null,
  checkout: "card" | "debit" | null,
): string {
  const how =
    checkout === "card"
      ? "Pay by credit card."
      : checkout === "debit"
        ? "Debit from checking."
        : null;
  const name = label.trim().replace(/\.$/, "");
  const cost = costCents === null ? null : `Modeled cost ${formatCents(costCents)}.`;
  return joinSentences([how, `${name}.`, cost]);
}

function emptyRecommendation(): { label: string | null; costCents: number | null } {
  return { label: null, costCents: null };
}

function recommendedFacts(
  analysis: FundingAnalysis | null,
  result: PurchaseImpactResult,
  extras: ImpactExtras,
): { label: string | null; costCents: number | null } {
  if (analysis) {
    const picked = recommendedCandidate(analysis);
    if (!picked) return emptyRecommendation();
    return { label: picked.label, costCents: picked.costs.totalCents };
  }
  const comparison = extras.strategyComparison;
  if (comparison?.recommendedId && !comparison.infeasible) {
    const picked = comparison.eligible.find((row) => row.candidateId === comparison.recommendedId);
    if (picked) return { label: picked.label, costCents: picked.estimatedCostCents };
  }
  const summary = result.candidateSummaries.find(
    (row) => row.feasible && !isHypotheticalTitle(row.title),
  );
  if (!summary) return emptyRecommendation();
  return { label: summary.title, costCents: summary.estimatedCostCents };
}

function alternateCheckoutOption(view: ImpactViewModel): {
  text: string;
  costCents: number | null;
} | null {
  if (!view.feasiblePath) return null;
  const how =
    view.safeToSpendMode === "card"
      ? "Pay by credit card."
      : view.safeToSpendMode === "debit"
        ? "Debit from checking."
        : null;
  if (!how) return null;
  const label = view.recommendedLabel?.trim().replace(/\.$/, "");
  const cost = view.recommendedCostCents;
  return {
    costCents: cost,
    text: joinSentences([
      how,
      label ? `${label}.` : null,
      cost !== null ? `Modeled cost ${formatCents(cost)}.` : null,
    ]),
  };
}

function analysisAfford(
  status: FundingAnalysisStatus,
  shortfall: boolean,
): { verdict: string; answer: string; tone: PurchaseImpactResult["affordability"] } {
  if (status === "feasible") {
    return {
      verdict: "This fits",
      answer: "Yes. Under these assumptions, this purchase fits.",
      tone: "covered",
    };
  }
  if (status === "needs_approval") {
    return {
      verdict: "Needs a decision",
      answer: shortfall
        ? "Not yet. This debit is larger than the cash set aside for bills, and the plan still needs approval. Nothing has been paid."
        : "Not yet. A way to cover this still needs approval, and nothing has been paid.",
      tone: "tradeoffs",
    };
  }
  return {
    verdict: "Does not fit",
    answer: shortfall
      ? "No. This debit is larger than the cash set aside for bills, and there is no feasible way to cover it."
      : "No. There is no feasible way to cover this under the current constraints.",
    tone: "not_safely_funded",
  };
}

function paymentFromAnalysis(
  analysis: FundingAnalysis,
  result: PurchaseImpactResult,
  mode: SafeToSpendMode,
  recommendPay: boolean,
): { checkoutLabel: string; sourceOfFunds: string; payAnswer: string } {
  const recommended = recommendedCandidate(analysis);
  const shown = shownMode(analysis, result, mode);
  if (shown === "unspecified") return paymentCopy(result, shown, EMPTY_EXTRAS, false);
  if (shown === "card") {
    const later = recommended ? laterSourceLabels(analysis, recommended) : [];
    return {
      checkoutLabel: "Credit card",
      sourceOfFunds: later.length
        ? `Later, from ${joinLabels(later)}. The card is only how you pay at checkout.`
        : "A later card bill. The card is only how you pay at checkout.",
      payAnswer: joinSentences([
        cardCheckoutSentence(result),
        analysisRecommendation(analysis, recommended, "card", recommendPay),
      ]),
    };
  }
  return {
    checkoutLabel: "Debit from checking",
    sourceOfFunds: "Checking. How you pay and where the money comes from are the same.",
    payAnswer: joinSentences([
      "A checking debit takes the money from checking now.",
      analysisRecommendation(analysis, recommended, "debit", recommendPay),
    ]),
  };
}

/**
 * Uses the analysis checkout when it matches the preview that was requested.
 * A debit delta keeps the debit wording, so a card recommendation cannot say checking was unchanged.
 */
function shownMode(
  analysis: FundingAnalysis,
  result: PurchaseImpactResult,
  mode: SafeToSpendMode,
): SafeToSpendMode {
  const recommended = recommendedCandidate(analysis);
  if (!recommended) return mode;
  const debit = result.immediate.debitCashDeltaCents;
  const resultIsDebit = debit !== undefined && debit !== 0;
  if (recommended.checkoutMethod === "card" && !resultIsDebit) return "card";
  if (recommended.checkoutMethod === "debit" && resultIsDebit) return "debit";
  return mode;
}

function analysisRecommendation(
  analysis: FundingAnalysis,
  recommended: FundingAnalysisCandidate | null,
  mode: "debit" | "card",
  recommendPay: boolean,
): string {
  if (!recommendPay || analysis.status === "infeasible" || !recommended) {
    return analysis.status === "feasible" ? "" : NO_FEASIBLE_STRATEGY;
  }
  const lead =
    mode === "card" || recommended.kind === "card_then_fund"
      ? `Recommended way to cover the later bill: ${recommended.label}.`
      : `Recommended way to pay: ${recommended.label}.`;
  const waiting =
    analysis.status === "needs_approval" ? "It still needs approval. Nothing has been paid." : null;
  return joinSentences([lead, waiting, costSentence(recommended)]);
}

function costSentence(candidate: FundingAnalysisCandidate): string {
  if (candidate.costs.totalCents === null) {
    return candidate.costs.totalUnavailableReason ?? "No modeled cost was returned.";
  }
  return `Modeled cost ${formatCents(candidate.costs.totalCents)}.`;
}

function timingFromAnalysis(
  analysis: FundingAnalysis,
  result: PurchaseImpactResult,
  mode: SafeToSpendMode,
): string {
  const recommended = recommendedCandidate(analysis);
  const moves = recommended ? describeFlows(analysis, recommended) : [];
  const base = timingAnswer(result, shownMode(analysis, result, mode));
  if (moves.length === 0) return base;
  return joinSentences([base, ...moves]);
}

function describeFlows(analysis: FundingAnalysis, candidate: FundingAnalysisCandidate): string[] {
  const nodes = new Map(analysis.nodes.map((node) => [node.id, node]));
  const lines: string[] = [];
  for (const flow of candidate.flows) {
    const from = nodes.get(flow.fromNode);
    const to = nodes.get(flow.toNode);
    if (!from || !to) continue;
    const when = formatPopupDate(flow.date);
    const amount = formatCents(flow.amountCents);
    if (flow.phase === "checkout") {
      lines.push(
        candidate.checkoutMethod === "card"
          ? `At checkout on ${when}, the card charge is ${amount}.`
          : `Checking drops by ${amount} on ${when}.`,
      );
    } else {
      lines.push(`Later, on ${when}, ${from.label} covers ${amount} of ${to.label}.`);
    }
  }
  return unique(lines);
}

function laterSourceLabels(
  analysis: FundingAnalysis,
  candidate: FundingAnalysisCandidate,
): string[] {
  const nodes = new Map(analysis.nodes.map((node) => [node.id, node]));
  const labels: string[] = [];
  for (const flow of candidate.flows) {
    if (flow.phase !== "later") continue;
    const from = nodes.get(flow.fromNode);
    if (!from || from.kind === "purchase" || from.kind === "statement" || from.kind === "bill") {
      continue;
    }
    labels.push(from.label);
  }
  return unique(labels);
}

function analysisAlternatives(
  analysis: FundingAnalysis,
  shortfallCents: number | null,
  skipId: string | null,
): string[] {
  const lines: string[] = [];
  for (const candidate of analysis.candidates) {
    if (candidate.id === skipId) continue;
    if (candidate.id === analysis.recommendedCandidateId && candidate.feasible) continue;
    if (!candidate.feasible && infeasibleCandidateSentence(candidate.label, shortfallCents)) {
      continue;
    }
    if (candidate.feasible) {
      lines.push(`Another option: ${candidate.label}.`);
      continue;
    }
    const text = candidate.rejectionReasons
      .map((reason) => plainRejection(reason.text))
      .find((reason): reason is string => reason !== null);
    if (text) lines.push(text);
  }
  return lines.slice(0, 4);
}

function recommendedCandidate(analysis: FundingAnalysis): FundingAnalysisCandidate | null {
  if (!analysis.recommendedCandidateId) return null;
  return (
    analysis.candidates.find(
      (candidate) => candidate.id === analysis.recommendedCandidateId && candidate.feasible,
    ) ?? null
  );
}

function plainRejection(text: string): string | null {
  const plain = presentReason(text);
  if (/[a-z]+_[a-z0-9]+/.test(plain)) return null;
  return plain;
}

function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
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
    return `Without new funding, checking first goes under its floor on ${formatPopupDate(date)}.`;
  }
  if (extra === 0 && !date) return "No additional funding beyond the current plan.";
  if (extra === 0 && date) {
    return `No additional funding beyond the current plan. Without new funding, checking first goes under its floor on ${formatPopupDate(date)}.`;
  }
  if (extra === null) return "Additional funding: not calculated.";
  const amount = formatCents(extra);
  const when = date ? formatPopupDate(date) : null;
  const prior = date ? baselineShortOnOrBefore(result.baselineForecast, date) : null;
  const debit = result.immediate.debitCashDeltaCents;
  const covered =
    debit !== undefined &&
    extra === -debit &&
    extra > 0 &&
    result.safeToSpend.afterCents !== null &&
    result.safeToSpend.afterCents >= 0;
  if (prior && extra > 0) {
    return `Your forecast is already short on ${formatPopupDate(prior)}; this purchase adds ${amount} to the gap.`;
  }
  if (covered && when && date && fundedDayHolds(result, date)) {
    return `The unfunded forecast is short on ${when}; this purchase adds ${amount} to that gap. The cash set aside for bills above still covers this debit.`;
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

/**
 * Formats a scenario date for the popup.
 *
 * @param iso - `YYYY-MM-DD`. No timezone is applied.
 * @returns `Mon D`, such as `Oct 25` or `Nov 2`. An unreadable string is returned unchanged.
 *   Does not throw.
 * Side effects: none.
 */
export function formatPopupDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match?.[2] || !match[3]) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  if (!month || day < 1 || day > 31) return iso;
  return `${month} ${day}`;
}

function affordCopy(
  result: PurchaseImpactResult,
  shortfall: boolean,
  blocked: boolean,
): { verdict: string; answer: string; tone: PurchaseImpactResult["affordability"] } {
  if (shortfall) {
    return {
      verdict: "More than the cash set aside",
      answer: "No. This debit is larger than the cash set aside for bills.",
      tone: "not_safely_funded",
    };
  }
  if (blocked) {
    return {
      verdict: "Does not fit",
      answer: "No. There is no feasible way to cover this under the current constraints.",
      tone: "not_safely_funded",
    };
  }
  return {
    verdict: VERDICT[result.affordability],
    answer: AFFORD[result.affordability],
    tone: result.affordability,
  };
}

function paymentCopy(
  result: PurchaseImpactResult,
  mode: SafeToSpendMode,
  extras: ImpactExtras,
  allowSuccess: boolean,
): { checkoutLabel: string; sourceOfFunds: string; payAnswer: string } {
  if (mode === "unspecified") {
    return {
      checkoutLabel: "Not chosen",
      sourceOfFunds: "Nothing was applied, so no source of funds was chosen.",
      payAnswer: "Choose checking or a credit card. Nothing was applied yet.",
    };
  }
  if (mode === "debit") {
    return {
      checkoutLabel: "Debit from checking",
      sourceOfFunds: "Checking. How you pay and where the money comes from are the same.",
      payAnswer: joinSentences([
        "A checking debit takes the money from checking now.",
        recommendationSentence(result, extras, allowSuccess, "debit"),
      ]),
    };
  }
  return {
    checkoutLabel: "Credit card",
    sourceOfFunds: "A later card bill. The card is only how you pay at checkout.",
    payAnswer: joinSentences([
      cardCheckoutSentence(result),
      recommendationSentence(result, extras, allowSuccess, "card"),
    ]),
  };
}

function cardCheckoutSentence(result: PurchaseImpactResult): string {
  const base = "Paying by card is the checkout method, not the source of funds. Checking does not.";
  const credit = result.immediate.cardAvailableCreditDeltaCents;
  if (credit !== undefined && credit !== 0) {
    return `${base} Available credit drops now. The charge becomes a bill on a later statement.`;
  }
  return `${base} The charge becomes a bill on a later statement. This preview does not invent an available-credit drop.`;
}

function recommendationSentence(
  result: PurchaseImpactResult,
  extras: ImpactExtras,
  allowSuccess: boolean,
  mode: "debit" | "card",
): string {
  const comparison = extras.strategyComparison;
  if (comparison?.infeasible) return NO_FEASIBLE_STRATEGY;
  const fromServer = usableProse(extras.recommendation, allowSuccess);
  if (fromServer) return fromServer;
  if (comparison && comparison.recommendedId && allowSuccess) {
    const picked = comparison.eligible.find((row) => row.candidateId === comparison.recommendedId);
    if (picked) {
      const fact = picked.facts.map((item) => usableProse(item, allowSuccess)).find(Boolean);
      const cost =
        picked.estimatedCostCents === null
          ? "No modeled cost was returned."
          : `Modeled cost ${formatCents(picked.estimatedCostCents)}.`;
      const lead =
        mode === "card"
          ? `Recommended way to cover the later bill: ${picked.label}.`
          : `Recommended way to pay: ${picked.label}.`;
      return joinSentences([lead, fact ?? null, cost]);
    }
  }
  return planTone(result, mode);
}

function planTone(result: PurchaseImpactResult, mode: "debit" | "card"): string {
  const title = result.candidateSummaries.find((row) => row.title)?.title ?? "";
  const conditional = /conditional/i.test(title);
  const feasible = result.candidateSummaries.some((row) => row.feasible);
  const infeasible =
    result.candidateSummaries.length > 0 && result.candidateSummaries.every((row) => !row.feasible);
  if (conditional) return "The modeled plan depends on money that is not confirmed yet.";
  if (infeasible || result.affordability === "not_safely_funded") {
    return mode === "card"
      ? "No feasible way to cover the later bill was returned."
      : "No feasible way to cover this debit was returned.";
  }
  if (feasible || result.affordability === "covered") {
    return "A feasible plan is on file. This preview does not move the money.";
  }
  return "This preview does not buy, transfer, or sell anything.";
}

function timingAnswer(result: PurchaseImpactResult, mode: SafeToSpendMode): string {
  if (mode === "unspecified") return "No payment was applied, so no money moves in this preview.";
  if (mode === "debit") {
    const delta = result.immediate.debitCashDeltaCents;
    const when =
      result.paymentTiming.projectedPurchasePayableOn ?? result.purchase.intendedPurchaseOn;
    const date = formatPopupDate(when);
    if (delta === undefined) return "Checking does not show a change for this preview.";
    const amount = formatCents(Math.abs(delta));
    const move =
      delta < 0
        ? `Checking drops by ${amount} on ${date}.`
        : `Checking changes by ${formatCents(delta)} on ${date}.`;
    return `${move} ${confidenceSentence(result.paymentTiming.timingConfidence)}`;
  }
  const lines = ["Nothing leaves checking today."];
  const credit = result.immediate.cardAvailableCreditDeltaCents;
  const codes = new Set([...result.warningCodes, ...result.rejectionReasons]);
  if (codes.has("credit_card_missing")) {
    lines.push("No credit card is on this workspace.");
  } else if (codes.has("card_available_credit_insufficient")) {
    lines.push("Available credit is not enough for this charge.");
  } else if (credit !== undefined && credit !== 0) {
    lines.push(`Available credit drops by ${formatCents(Math.abs(credit))} now.`);
  } else if (credit === undefined || codes.has("card_available_credit_unknown")) {
    lines.push("Available credit is not on file, so this preview does not invent a limit.");
  }
  const payable = result.paymentTiming.projectedPurchasePayableOn;
  if (payable) {
    lines.push(
      `The charge lands on the next statement and is due ${formatPopupDate(payable)}. ${confidenceSentence(result.paymentTiming.timingConfidence)} It becomes a bill you still have to cover.`,
    );
  } else {
    lines.push("No statement date is on file, so this preview does not invent one.");
  }
  if (result.paymentTiming.nextStatementDueCents !== undefined) {
    lines.push(
      `The statement already issued stays ${formatCents(result.paymentTiming.nextStatementDueCents)}. This purchase is not added to it.`,
    );
  }
  return lines.join(" ");
}

function confidenceSentence(
  confidence: PurchaseImpactResult["paymentTiming"]["timingConfidence"],
): string {
  if (confidence === "confirmed") return "That date is confirmed.";
  if (confidence === "estimated") return "That date is estimated.";
  return "That date is not confirmed.";
}

function alternatives(comparison: StrategyComparison | null, allowSuccess: boolean): string[] {
  if (!comparison) return [];
  const lines: string[] = [];
  for (const row of comparison.eligible) {
    if (row.candidateId === comparison.recommendedId) continue;
    const fact = row.facts.map((item) => usableProse(item, allowSuccess)).find(Boolean);
    lines.push(fact ? `Another option: ${row.label}. ${fact}` : `Another option: ${row.label}.`);
  }
  for (const row of comparison.rejected) {
    const fact = row.facts.map((item) => usableProse(item, allowSuccess)).find(Boolean);
    lines.push(fact ? `Not used: ${row.label}. ${fact}` : `Not used: ${row.label}.`);
  }
  return lines.slice(0, 4);
}

function usableProse(text: string | null, allowSuccess: boolean): string | null {
  if (!text) return null;
  const plain = presentReason(text);
  if (/[a-z]+_[a-z0-9]+/.test(plain)) return null;
  if (!allowSuccess && SETTLED_SUCCESS.test(plain)) return null;
  return plain;
}

function planSentence(status: string): string {
  const word = status.toLowerCase();
  if (word === "conditional") return "The modeled plan depends on money that is not confirmed yet.";
  if (word === "infeasible")
    return "The modeled plan is not feasible under the current constraints.";
  if (word === "approved")
    return "The workspace has a plan waiting. This preview does not carry it out.";
  if (word === "feasible" || word === "proposed") {
    return "A feasible plan is on file. This preview does not move the money.";
  }
  return "The modeled plan is included with the evidence.";
}

function joinSentences(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => Boolean(part)).join(" ");
}

function spendMode(result: PurchaseImpactResult): SafeToSpendMode {
  const debit = result.immediate.debitCashDeltaCents;
  const card = result.immediate.cardAvailableCreditDeltaCents;
  const codes = new Set([...result.rejectionReasons, ...result.warningCodes]);
  if (debit !== undefined && debit !== 0) return "debit";
  if (
    card !== undefined ||
    codes.has("card_available_credit_unknown") ||
    codes.has("card_available_credit_insufficient") ||
    codes.has("credit_card_missing") ||
    codes.has("card_due_date_unknown") ||
    codes.has("grace_period_unknown") ||
    codes.has("card_payable_outside_horizon")
  ) {
    return "card";
  }
  if (codes.has("payment_method_required")) return "unspecified";
  if (debit !== undefined) return "debit";
  return "card";
}

function safeNote(
  mode: SafeToSpendMode,
  before: number | null,
  after: number | null,
  allowSuccess: boolean,
): string {
  const figure = allowSuccess ? "safe to spend" : "cash set aside for bills";
  if (before === null && after === null) {
    return "This figure was not computed. Verified checking data is missing.";
  }
  if (mode === "debit" && after !== null && after < 0) {
    return `This is how far the debit exceeds the ${figure}. It is not an account balance.`;
  }
  if (mode === "card") {
    return "Checking is unchanged today.";
  }
  if (allowSuccess) return "This is the server's safe to spend after the purchase.";
  return `This is the ${figure} from the server.`;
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
      `The charge is due ${formatPopupDate(result.paymentTiming.projectedPurchasePayableOn)}. ${confidenceSentence(result.paymentTiming.timingConfidence)}`,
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
