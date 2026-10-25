/**
 * @module
 * Read-only funding analysis for one reviewed purchase.
 *
 * Ranks with `optimizeFunding` on the books `scenarioOptimizeInputs` already
 * drafted, so a card purchase uses the same payable date as
 * `evaluateScenarioImpact`. This module does not price a second tax model and
 * does not write a plan. Money is integer cents. Dates are `YYYY-MM-DD`.
 */
import {
  CONTRACT_SCHEMA_VERSION,
  NO_FEASIBLE_STRATEGY,
  cents,
  instrumentKeyForHolding,
  type AssetPolicy,
  type DailyForecast,
  type FinancialAccount,
  type FundingAction,
  type FundingPlan,
  type Holding,
  type Inflow,
  type IsoDate,
  type Policy,
  type ProposedChange,
  type PurchaseDraft,
  type StrategyReasonCode,
} from "@/lib/contracts";
import {
  fundingAnalysisSchema,
  type FundingAnalysis,
  type FundingAnalysisCandidate,
  type FundingAnalysisCost,
  type FundingAnalysisDay,
  type FundingAnalysisMarker,
  type FundingAnalysisNode,
  type FundingAnalysisStatus,
  type FundingCandidateKind,
  type FundingCheckoutMethod,
  type FundingFlow,
  type FundingFloorViolation,
  type FundingLowestBalance,
  type FundingNodeKind,
  type FundingPortfolioImpact,
  type FundingRejection,
} from "@/lib/contracts/fundingAnalysis";
import { validateSaleLegs } from "@/lib/finance/assetPolicyRules";
import { addCalendarDays } from "@/lib/finance/dates";
import { parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import { FinanceError } from "@/lib/finance/errors";
import { overridesFromAssumptions, evaluateFeasibility } from "@/lib/finance/feasibility";
import { roundHalfAwayFromZero } from "@/lib/finance/money";
import { optimizeFunding } from "@/lib/finance/optimizer";
import { derivePlanStatus, type PlanLifecycle } from "@/lib/finance/planStatus";
import { describeSaleMath, summarizeFundingPlanSales } from "@/lib/finance/portfolioTax";
import { projectDailyBalances } from "@/lib/finance/project";
import { scenarioOptimizeInputs, type ScenarioSnapshot } from "@/lib/finance/scenarioImpact";
import {
  checkingUncertainty,
  normalizeSnapshot,
  primaryChecking,
  savingsAccounts,
} from "@/lib/finance/snapshot";
import { compareStrategyCandidates } from "@/lib/finance/strategyComparison";
import type { OptimizeInput } from "@/lib/finance/types";

const LAB_SHOCKS: Readonly<Record<number, 0.1 | 0.2 | 0.3>> = {
  [-10]: 0.1,
  [-20]: 0.2,
  [-30]: 0.3,
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;

/**
 * Knobs for one Jeronimo-style read.
 * Omitted fields keep the snapshot. Amounts are cents. `marketShockPct` is a
 * percent, so `-10` is a 10% drop. Dates are `YYYY-MM-DD`.
 */
export interface FundingAnalysisOverrides {
  /** Replaces the reviewed purchase amount. Cents. */
  purchaseCents?: number;
  /** Sets the earliest unverified inflow's `expectedOn`. Does not mark it verified. */
  paycheckDate?: IsoDate;
  /** Sets that inflow's amount. Cents. */
  paycheckCents?: number;
  /** Replaces the checking reserve. Cents. */
  checkingFloorCents?: number;
  /**
   * Tickers that keep a `never_sell` policy.
   * Omitted keeps the snapshot policies. An empty list drops every `never_sell`.
   */
  protectedSymbols?: readonly string[];
  /**
   * Percent move in marks. `-10`, `-20`, and `-30` use the lab haircut.
   * Any other percent scales marks once and does not also set that haircut.
   */
  marketShockPct?: number;
}

/** Inputs for one checkout. The snapshot is not modified. */
export interface BuildFundingAnalysisInput {
  snapshot: ScenarioSnapshot;
  policy: Policy;
  purchase: PurchaseDraft;
  /** `card` drafts a credit-card checkout. `debit` leaves checking on the purchase date. */
  checkout: FundingCheckoutMethod;
  /** Card account to charge. Omitted uses the first forecast card. */
  cardAccountId?: string;
}

/**
 * Analysis plus the server headline.
 * `headline` is `derivePlanStatus`. The view model itself is unchanged.
 */
export interface FundingAnalysisReport {
  analysis: FundingAnalysis;
  headline: string;
  lifecycle: PlanLifecycle;
}

/**
 * Builds the decision-screen view for one checkout.
 *
 * @param input - Snapshot, reserve policy, and the reviewed purchase. Amounts are cents.
 * @returns A `FundingAnalysis`. `recommendedCandidateId` is null when the ranked plan is infeasible.
 *   `timeline.withPlan` is empty in that case. Card and debit are separate calls.
 * @throws FinanceError `invalid_scenario` when the draft date is outside the horizon or the view fails its schema.
 * Side effects: none.
 */
export function buildFundingAnalysis(input: BuildFundingAnalysisInput): FundingAnalysis {
  return assemble(input).analysis;
}

/**
 * Applies overrides, then builds the analysis.
 * `protectedSymbols: []` removes `never_sell`. A paycheck date is written onto
 * `expectedOn` and stays unverified. `-10`, `-20`, and `-30` use the lab
 * haircut. Other percents scale marks once.
 *
 * @param snapshot - Books before the purchase. Not modified.
 * @param policy - Reserve and permission policy. A floor override copies it.
 * @param purchase - Reviewed draft. A `purchaseCents` override copies the amount.
 * @param overrides - Omitted fields keep the snapshot. Amounts are cents. `marketShockPct` is a percent.
 * @param checkout - `card` or `debit`. Default is `card`.
 * @param cardAccountId - Card to charge when `checkout` is `card`.
 * @returns The view, the server headline, and the lifecycle. Nothing is stored.
 * @throws FinanceError `invalid_scenario` when an override has no inflow to move, a non-positive scale, or a bad draft.
 * Side effects: none.
 */
export function analyzeFunding(
  snapshot: ScenarioSnapshot,
  policy: Policy,
  purchase: PurchaseDraft,
  overrides: FundingAnalysisOverrides = {},
  checkout: FundingCheckoutMethod = "card",
  cardAccountId?: string,
): FundingAnalysisReport {
  const applied = applyOverrides(snapshot, policy, purchase, overrides);
  return assemble({
    snapshot: applied.snapshot,
    policy: applied.policy,
    purchase: applied.purchase,
    checkout,
    ...(cardAccountId ? { cardAccountId } : {}),
  });
}

function assemble(input: BuildFundingAnalysisInput): FundingAnalysisReport {
  const change = purchaseChange(input);
  const books = scenarioOptimizeInputs(
    input.snapshot,
    [change],
    input.policy,
    input.snapshot.asOfDate,
  );
  const hypothetical = books.hypothetical;
  const normalized = normalizeSnapshot(hypothetical);
  const uncertain = checkingUncertainty(normalized);
  if (books.purchase && !books.purchase.applied) {
    return blockedPurchase(
      input,
      books.purchase.rejectionReasons,
      hypothetical,
      uncertain.length > 0,
    );
  }

  const decision = optimizeFunding(hypothetical);
  const baselineDecision = optimizeFunding(books.baseline);
  const winner = decision.plan;
  const feasibility = evaluateFeasibility(winner, hypothetical, hypothetical.policy);
  const comparison = comparisonRows(decision, hypothetical);
  const protection = protectionNotes(hypothetical.holdings ?? [], hypothetical.assetPolicies ?? []);
  const nodeBook = buildNodes(hypothetical, input.purchase, protection.keys);
  const seen = new Set<string>();
  const candidates: FundingAnalysisCandidate[] = [];
  for (const plan of decision.candidates) {
    const signature = actionSignature(plan);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const rowFeasibility =
      plan.id === winner.id
        ? feasibility
        : evaluateFeasibility(plan, hypothetical, hypothetical.policy);
    const forecast =
      plan.id === winner.id
        ? decision.forecast
        : candidateForecast(plan, hypothetical, uncertain.length > 0);
    candidates.push(
      toCandidate(
        plan,
        input.checkout,
        rowFeasibility.reasons,
        comparison.get(plan.id),
        forecast,
        hypothetical,
        nodeBook.ids,
        protection,
        books.purchase?.newObligationId ?? null,
        input.purchase,
      ),
    );
  }

  const status = mapStatus(winner.status);
  const recommendedCandidateId = status === "infeasible" ? null : winner.id;
  const withPlan =
    uncertain.length > 0 || winner.status === "infeasible"
      ? []
      : sliceDays(decision.forecast, hypothetical);
  const analysis = finish({
    asOfDate: hypothetical.asOfDate,
    purchaseAmountCents: input.purchase.amountCents,
    merchant: clip(input.purchase.merchant, 80),
    status,
    recommendedCandidateId,
    candidates,
    nodes: nodeBook.nodes,
    timeline: {
      checkingFloorCents: hypothetical.policy.checkingFloorCents,
      savingsFloorCents: hypothetical.policy.savingsFloorCents,
      baseline: uncertain.length ? [] : sliceDays(baselineDecision.forecast, books.baseline),
      withPurchase: uncertain.length
        ? []
        : sliceDays(
            projectDailyBalances({
              ...hypothetical,
              plannedActions: [],
              explainedLane: "conditional",
            }),
            hypothetical,
          ),
      withPlan,
      markers: markers(
        hypothetical,
        input.purchase,
        books.purchase?.newObligationId ?? null,
        winner,
        status,
      ),
    },
    policiesApplied: (hypothetical.assetPolicies ?? [])
      .filter((policy) => policy.enabled && policy.deletedAt === undefined)
      .map((policy) => ({
        instrumentKey: policy.instrumentKey,
        rule: policy.rule,
        label: clip(`${policy.instrumentKey} ${policy.rule}`, 200),
      })),
    debug: {
      engineVersion: CONTRACT_SCHEMA_VERSION,
      planIds: candidates.map((candidate) => candidate.id),
      candidateIds: candidates.map((candidate) => candidate.id),
      forecastHash: winner.forecastHash,
      obligationIds: [...winner.obligationIds],
    },
  });
  const lowest = analysis.candidates.find((candidate) => candidate.id === winner.id)?.lowestBalance;
  const derived = derivePlanStatus({
    context: "hypothetical",
    planStatus: winner.status,
    protectedFeasible: feasibility.protectedFeasible,
    reasons: feasibility.reasons,
    lowestCheckingCents: lowest?.cents ?? null,
    checkingFloorCents: hypothetical.policy.checkingFloorCents,
  });
  return { analysis, headline: derived.headline, lifecycle: derived.lifecycle };
}

function blockedPurchase(
  input: BuildFundingAnalysisInput,
  reasons: readonly string[],
  hypothetical: OptimizeInput,
  uncertain: boolean,
): FundingAnalysisReport {
  const normalized = normalizeSnapshot(hypothetical);
  const checking = primaryChecking(normalized.accounts);
  const forecast = uncertain ? [] : projectDailyBalances({ ...hypothetical, plannedActions: [] });
  const nodeBook = buildNodes(hypothetical, input.purchase, []);
  const rejectionReasons = reasons.map((reason) => purchaseRejection(reason));
  if (rejectionReasons.length === 0) {
    rejectionReasons.push({ code: "insufficient_data", text: NO_FEASIBLE_STRATEGY });
  }
  const candidate: FundingAnalysisCandidate = {
    id: "purchase-not-applied",
    kind: input.checkout === "card" ? "card_then_fund" : "cash",
    label: "Purchase was not applied",
    feasible: false,
    rejectionReasons,
    costs: emptyCosts(clip(rejectionReasons[0]?.text ?? NO_FEASIBLE_STRATEGY, 240)),
    checkoutMethod: input.checkout,
    flows: [],
    lowestBalance: lowestBalance(forecast, checking, hypothetical.asOfDate),
    floorViolations: floorViolations(forecast, normalized),
    portfolioImpact: {
      soldInstrumentKeys: [],
      protectedInstrumentKeys: [],
      illustrativeGainCents: null,
      notes: [],
    },
  };
  const analysis = finish({
    asOfDate: hypothetical.asOfDate,
    purchaseAmountCents: input.purchase.amountCents,
    merchant: clip(input.purchase.merchant, 80),
    status: "infeasible",
    recommendedCandidateId: null,
    candidates: [candidate],
    nodes: nodeBook.nodes,
    timeline: {
      checkingFloorCents: hypothetical.policy.checkingFloorCents,
      savingsFloorCents: hypothetical.policy.savingsFloorCents,
      baseline: sliceDays(forecast, hypothetical),
      withPurchase: sliceDays(forecast, hypothetical),
      withPlan: [],
      markers: markers(hypothetical, input.purchase, null, null, "infeasible"),
    },
    policiesApplied: [],
    debug: {
      engineVersion: CONTRACT_SCHEMA_VERSION,
      planIds: [],
      candidateIds: [candidate.id],
      forecastHash: null,
      obligationIds: [...hypothetical.obligationIds],
    },
  });
  const derived = derivePlanStatus({
    context: "hypothetical",
    planStatus: "infeasible",
    protectedFeasible: false,
    reasons: reasons.map(String),
    lowestCheckingCents: candidate.lowestBalance.cents,
    checkingFloorCents: hypothetical.policy.checkingFloorCents,
  });
  return { analysis, headline: derived.headline, lifecycle: derived.lifecycle };
}

function toCandidate(
  plan: FundingPlan,
  checkout: FundingCheckoutMethod,
  reasons: readonly string[],
  compared: { reasonCodes: readonly StrategyReasonCode[]; facts: readonly string[] } | undefined,
  forecast: readonly DailyForecast[],
  input: OptimizeInput,
  nodeIds: ReadonlySet<string>,
  protection: { keys: string[]; notes: string[] },
  statementId: string | null,
  purchase: PurchaseDraft,
): FundingAnalysisCandidate {
  const normalized = normalizeSnapshot(input);
  const kind = classify(checkout, plan.actions);
  const feasible = plan.status !== "infeasible";
  const sales = summarizeFundingPlanSales(normalized, plan);
  return {
    id: plan.id,
    kind,
    label: labelFor(plan, kind),
    feasible,
    rejectionReasons: rejectionReasons(plan, feasible, reasons, compared),
    costs: costsFor(plan, sales),
    checkoutMethod: checkout,
    flows: flowsFor(plan, checkout, input, nodeIds, statementId, purchase),
    lowestBalance: lowestBalance(forecast, primaryChecking(normalized.accounts), input.asOfDate),
    floorViolations: floorViolations(forecast, normalized),
    portfolioImpact: portfolioImpact(plan, normalized.holdings, sales, protection),
  };
}

function classify(
  checkout: FundingCheckoutMethod,
  actions: readonly FundingAction[],
): FundingCandidateKind {
  const sells = actions.some(
    (action) => action.kind === "sell_security" || action.kind === "sell_crypto",
  );
  const draws = actions.some(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  if (sells && draws) return "hybrid";
  if (draws) return "credit_line";
  if (checkout === "card") return sells ? "card_then_fund" : "cash";
  return sells ? "liquidate" : "cash";
}

function labelFor(plan: FundingPlan, kind: FundingCandidateKind): string {
  const family = plan.explanationFacts.find((fact) => fact.startsWith("Comparison family:"));
  if (family) {
    const name = family
      .replace("Comparison family:", "")
      .replace(/\.$/, "")
      .trim()
      .replaceAll("_", " ");
    if (name.length > 0) {
      return clip(name.charAt(0).toUpperCase() + name.slice(1), 200);
    }
  }
  if (kind === "card_then_fund") return "Card now, fund the statement later";
  if (kind === "liquidate") return "Sell lots";
  if (kind === "credit_line") return "Approved credit line";
  if (kind === "hybrid") return "Sale and approved credit line";
  return "Checking and savings";
}

function rejectionReasons(
  plan: FundingPlan,
  feasible: boolean,
  reasons: readonly string[],
  compared: { reasonCodes: readonly StrategyReasonCode[]; facts: readonly string[] } | undefined,
): FundingRejection[] {
  if (feasible) {
    const whyNot = (compared?.facts ?? []).find((fact) =>
      fact.startsWith("Why not this candidate"),
    );
    return whyNot ? [{ code: "unfavorable_cost", text: clip(whyNot, 400) }] : [];
  }
  const codes = new Set<StrategyReasonCode>();
  for (const reason of reasons) codes.add(reasonCode(reason));
  const policyReason = reasons.some((reason) => /policy|protected|disallow|POLICY_/i.test(reason));
  for (const code of compared?.reasonCodes ?? []) {
    if (code === "unfavorable_cost") continue;
    if (code === "blocked_by_policy" && !policyReason) continue;
    codes.add(code);
  }
  if (codes.size === 0) codes.add("insufficient_liquidity");
  const rows: FundingRejection[] = [];
  for (const code of codes) {
    rows.push({
      code,
      text: clip(textForCode(code, reasons, compared?.facts ?? [], plan.explanationFacts), 400),
    });
  }
  return rows;
}

function textForCode(
  code: StrategyReasonCode,
  reasons: readonly string[],
  facts: readonly string[],
  explanation: readonly string[],
): string {
  const bag = [...reasons, ...facts, ...explanation].filter(
    (line) => !line.startsWith("Why recommended"),
  );
  const tests: Record<StrategyReasonCode, (line: string) => boolean> = {
    blocked_by_policy: (line) => /policy|protected|disallow|POLICY_/i.test(line),
    insufficient_liquidity: (line) => /short \d+ cents|floor|liquidity/i.test(line),
    settlement_too_late: (line) => /settle/i.test(line),
    unapproved_credit: (line) => /credit|borrow|hypothetical financing/i.test(line),
    unfavorable_cost: (line) => /cost/i.test(line),
    portfolio_risk: (line) => /risk|market drop/i.test(line),
    insufficient_data: (line) => /missing|unknown|unavailable|not a complete/i.test(line),
  };
  return (
    bag.find((line) => line.length > 0 && tests[code](line)) ??
    bag.find((line) => line.length > 0) ??
    NO_FEASIBLE_STRATEGY
  );
}

function reasonCode(text: string): StrategyReasonCode {
  if (/settle/i.test(text)) return "settlement_too_late";
  if (/hypothetical|borrow|unapproved/i.test(text)) return "unapproved_credit";
  if (/policy|protected|disallow/i.test(text)) return "blocked_by_policy";
  if (/unknown|missing|unavailable/i.test(text)) return "insufficient_data";
  return "insufficient_liquidity";
}

function purchaseRejection(reason: string): FundingRejection {
  if (reason === "card_available_credit_insufficient" || reason === "checking_account_missing") {
    return { code: "insufficient_liquidity", text: reason };
  }
  if (reason === "credit_card_missing" || reason === "payment_method_required") {
    return { code: "insufficient_data", text: reason };
  }
  return { code: "blocked_by_policy", text: clip(reason, 400) };
}

function costsFor(
  plan: FundingPlan,
  sales: ReturnType<typeof summarizeFundingPlanSales>,
): FundingAnalysisCost {
  const breakdown = plan.costBreakdown;
  const interestCents = (breakdown.loan_interest ?? 0) + (breakdown.card_interest ?? 0);
  const feesCents = breakdown.fees ?? breakdown.brokerage_fees ?? 0;
  const forgoneYieldCents = breakdown.forgone_savings_yield ?? 0;
  const published = breakdown.capital_gains_tax;
  let shortTermTaxCents: number | null = null;
  let longTermTaxCents: number | null = null;
  let combinedTaxCents: number | null = published === undefined ? null : published;
  if (
    sales &&
    sales.estimatedTaxCents !== null &&
    sales.shortTermTaxCents !== null &&
    sales.longTermTaxCents !== null &&
    published !== undefined &&
    sales.shortTermTaxCents + sales.longTermTaxCents === published
  ) {
    shortTermTaxCents = sales.shortTermTaxCents;
    longTermTaxCents = sales.longTermTaxCents;
    combinedTaxCents = published;
  }
  const totalCents = plan.estimatedCostCents;
  return {
    interestCents: cents(interestCents),
    shortTermTaxCents: shortTermTaxCents === null ? null : cents(shortTermTaxCents),
    longTermTaxCents: longTermTaxCents === null ? null : cents(longTermTaxCents),
    combinedTaxCents: combinedTaxCents === null ? null : cents(combinedTaxCents),
    feesCents: cents(feesCents),
    forgoneYieldCents: cents(forgoneYieldCents),
    totalCents,
    totalUnavailableReason: totalCents === null ? unavailableReason(plan) : null,
  };
}

function emptyCosts(reason: string): FundingAnalysisCost {
  return {
    interestCents: cents(0),
    shortTermTaxCents: null,
    longTermTaxCents: null,
    combinedTaxCents: null,
    feesCents: cents(0),
    forgoneYieldCents: cents(0),
    totalCents: null,
    totalUnavailableReason: clip(reason, 240),
  };
}

function unavailableReason(plan: FundingPlan): string {
  const fact = plan.explanationFacts.find((line) => line.startsWith("No modeled cash cost"));
  return clip(
    fact ?? "No modeled cash cost is shown because this candidate is not a complete funding path.",
    240,
  );
}

function portfolioImpact(
  plan: FundingPlan,
  holdings: readonly Holding[],
  sales: ReturnType<typeof summarizeFundingPlanSales>,
  protection: { keys: string[]; notes: string[] },
): FundingPortfolioImpact {
  const sold = new Set<string>();
  for (const action of plan.actions) {
    if (action.kind !== "sell_security" && action.kind !== "sell_crypto") continue;
    const holding = holdings.find(
      (row) => row.id === action.sourceId || row.lots.some((lot) => lot.id === action.sourceId),
    );
    if (!holding) continue;
    try {
      sold.add(instrumentKeyForHolding(holding));
    } catch {
      continue;
    }
  }
  const gain =
    sales && sales.shortTermGainCents !== null && sales.longTermGainCents !== null
      ? sales.shortTermGainCents + sales.longTermGainCents
      : null;
  const notes = [...protection.notes];
  if (sales) notes.push(sales.disclaimer);
  const loss = plan.explanationFacts.find((line) => line.includes("does not create a cash refund"));
  if (loss) notes.push(loss);
  const publishedTax = plan.costBreakdown.capital_gains_tax;
  if (sales && publishedTax !== undefined && sales.estimatedTaxCents === publishedTax) {
    const math = describeSaleMath(sales);
    if (math) notes.push(math);
  }
  return {
    soldInstrumentKeys: [...sold].sort(),
    protectedInstrumentKeys: [...protection.keys],
    illustrativeGainCents: gain === null ? null : cents(gain),
    notes: uniqueClip(notes, 400),
  };
}

function protectionNotes(
  holdings: readonly Holding[],
  policies: readonly AssetPolicy[],
): { keys: string[]; notes: string[] } {
  const active = policies.filter(
    (policy) => policy.enabled && policy.deletedAt === undefined && policy.rule === "never_sell",
  );
  const keys = [...new Set(active.map((policy) => policy.instrumentKey))].sort();
  const notes: string[] = [];
  for (const holding of holdings) {
    let key = "";
    try {
      key = instrumentKeyForHolding(holding);
    } catch {
      continue;
    }
    if (!keys.includes(key)) continue;
    const lot = holding.lots[0];
    if (!lot) continue;
    const result = validateSaleLegs(
      [
        {
          holdingId: holding.id,
          instrumentKey: key,
          lotId: lot.id,
          unitsToSell: "1",
        },
      ],
      holdings,
      policies,
    );
    for (const violation of result.violations) notes.push(violation.message);
  }
  return { keys, notes: uniqueClip(notes, 400) };
}

function flowsFor(
  plan: FundingPlan,
  checkout: FundingCheckoutMethod,
  input: OptimizeInput,
  nodeIds: ReadonlySet<string>,
  statementId: string | null,
  purchase: PurchaseDraft,
): FundingFlow[] {
  const flows: FundingFlow[] = [];
  const checking = primaryChecking(input.accounts ?? []);
  const purchaseTarget = nodeIds.has("purchase") ? "purchase" : null;
  const checkoutSource = checkout === "card" ? cardAccount(input.accounts ?? []) : checking;
  if (
    checkoutSource &&
    purchaseTarget &&
    nodeIds.has(checkoutSource.id) &&
    purchase.amountCents > 0
  ) {
    flows.push({
      id: "flow-checkout",
      fromNode: checkoutSource.id,
      toNode: purchaseTarget,
      amountCents: cents(purchase.amountCents),
      date: purchase.intendedPurchaseOn,
      phase: "checkout",
      costCents: cents(0),
      constraintIds: [],
    });
  }
  const laterTarget =
    checkout === "card" && statementId && nodeIds.has(statementId) ? statementId : purchaseTarget;
  let index = 0;
  for (const action of plan.actions) {
    const from = sourceNode(action, input, nodeIds);
    const to =
      action.kind === "checking_cash"
        ? laterTarget
        : action.destinationId && nodeIds.has(action.destinationId)
          ? action.destinationId
          : checking && nodeIds.has(checking.id)
            ? checking.id
            : null;
    if (!from || !to) continue;
    flows.push({
      id: flowId(index),
      fromNode: from,
      toNode: to,
      amountCents: cents(action.amountCents),
      date: action.expectedSettlementOn,
      phase: "later",
      costCents: cents(0),
      constraintIds: [],
    });
    index += 1;
  }
  return flows;
}

function sourceNode(
  action: FundingAction,
  input: OptimizeInput,
  nodeIds: ReadonlySet<string>,
): string | null {
  if (nodeIds.has(action.sourceId)) return action.sourceId;
  const holding = (input.holdings ?? []).find(
    (row) => row.id === action.sourceId || row.lots.some((lot) => lot.id === action.sourceId),
  );
  if (holding && nodeIds.has(holding.id)) return holding.id;
  return null;
}

function buildNodes(
  input: OptimizeInput,
  purchase: PurchaseDraft,
  protectedKeys: readonly string[],
): { nodes: FundingAnalysisNode[]; ids: Set<string> } {
  const nodes: FundingAnalysisNode[] = [];
  const ids = new Set<string>();
  const add = (node: FundingAnalysisNode) => {
    if (!ID_PATTERN.test(node.id) || ids.has(node.id)) return;
    ids.add(node.id);
    nodes.push(node);
  };
  for (const account of input.accounts) {
    const kind = accountNodeKind(account);
    if (!kind) continue;
    add({
      id: account.id,
      kind,
      label: clip(account.name, 120),
      locked: false,
      balanceCents: cents(accountHeadroom(account)),
    });
  }
  for (const holding of input.holdings ?? []) {
    let key = "";
    try {
      key = instrumentKeyForHolding(holding);
    } catch {
      key = "";
    }
    add({
      id: holding.id,
      kind: "holding",
      label: clip(holding.symbol, 120),
      locked: key.length > 0 && protectedKeys.includes(key),
      balanceCents: cents(holding.estimatedMarketValueCents),
    });
  }
  for (const obligation of input.obligations) {
    add({
      id: obligation.id,
      kind: obligation.type === "credit_card_statement" ? "statement" : "bill",
      label: clip(obligation.title, 120),
      locked: false,
      balanceCents: cents(obligation.amountCents),
    });
  }
  for (const inflow of input.inflows) {
    add({
      id: inflow.id,
      kind: "paycheck",
      label: clip(inflow.title, 120),
      locked: false,
      balanceCents: cents(inflow.amountCents),
    });
  }
  add({
    id: "purchase",
    kind: "purchase",
    label: clip(purchase.merchant, 120),
    locked: false,
    balanceCents: cents(purchase.amountCents),
  });
  return { nodes, ids };
}

function accountNodeKind(account: FinancialAccount): FundingNodeKind | null {
  if (account.kind === "checking") return "checking";
  if (account.kind === "savings") return "savings";
  if (account.kind === "credit_card") return "card";
  if (account.kind === "line_of_credit") return "credit_line";
  return null;
}

function accountHeadroom(account: FinancialAccount): number {
  if (account.kind === "credit_card" || account.kind === "line_of_credit") {
    if (account.availableCreditCents !== undefined) return account.availableCreditCents;
    if (account.creditLimitCents !== undefined && account.currentBalanceCents !== undefined) {
      return account.creditLimitCents - account.currentBalanceCents;
    }
  }
  return account.balanceCents ?? account.marketValueCents ?? account.currentBalanceCents ?? 0;
}

function lowestBalance(
  forecast: readonly DailyForecast[],
  checking: FinancialAccount | undefined,
  asOf: IsoDate,
): FundingLowestBalance {
  let best: DailyForecast | null = null;
  for (const day of forecast) {
    if (!best || day.checkingClosingCents < best.checkingClosingCents) best = day;
  }
  if (best && checking) {
    return { accountId: checking.id, cents: cents(best.checkingClosingCents), date: best.date };
  }
  return {
    accountId: checking?.id ?? "checking",
    cents: cents(checking?.balanceCents ?? 0),
    date: asOf,
  };
}

function floorViolations(
  forecast: readonly DailyForecast[],
  input: ReturnType<typeof normalizeSnapshot>,
): FundingFloorViolation[] {
  const checking = primaryChecking(input.accounts);
  const savings = savingsAccounts(input.accounts)[0];
  const rows: FundingFloorViolation[] = [];
  for (const day of forecast) {
    if (checking && day.checkingClosingCents < input.policy.checkingFloorCents) {
      rows.push({
        accountId: checking.id,
        date: day.date,
        balanceCents: cents(day.checkingClosingCents),
        floorCents: cents(input.policy.checkingFloorCents),
        shortfallCents: cents(input.policy.checkingFloorCents - day.checkingClosingCents),
      });
    }
    if (savings && day.savingsClosingCents < input.policy.savingsFloorCents) {
      rows.push({
        accountId: savings.id,
        date: day.date,
        balanceCents: cents(day.savingsClosingCents),
        floorCents: cents(input.policy.savingsFloorCents),
        shortfallCents: cents(input.policy.savingsFloorCents - day.savingsClosingCents),
      });
    }
  }
  return rows;
}

function markers(
  input: OptimizeInput,
  purchase: PurchaseDraft,
  statementId: string | null,
  winner: FundingPlan | null,
  status: FundingAnalysisStatus,
): FundingAnalysisMarker[] {
  const rows: FundingAnalysisMarker[] = [
    {
      id: "mk-purchase",
      date: purchase.intendedPurchaseOn,
      label: clip(purchase.merchant, 160),
      amountCents: cents(purchase.amountCents),
      kind: "purchase",
    },
  ];
  for (const obligation of input.obligations) {
    rows.push({
      id: markerId(`mk-${obligation.id}`),
      date: obligation.dueDate,
      label: clip(obligation.title, 160),
      amountCents: cents(obligation.amountCents),
      kind:
        obligation.id === statementId || obligation.type === "credit_card_statement"
          ? "statement"
          : "bill",
    });
  }
  for (const inflow of input.inflows) {
    rows.push({
      id: markerId(`mk-${inflow.id}`),
      date: inflow.expectedOn,
      label: clip(inflow.title, 160),
      amountCents: cents(inflow.amountCents),
      kind: "paycheck",
    });
  }
  if (winner && status !== "infeasible") {
    winner.actions.forEach((action, index) => {
      if (action.kind === "checking_cash") return;
      rows.push({
        id: markerId(`mk-fund-${index}-${action.expectedSettlementOn}`),
        date: action.expectedSettlementOn,
        label: clip(action.kind, 160),
        amountCents: cents(action.amountCents),
        kind: "funding",
      });
    });
  }
  return rows;
}

function sliceDays(forecast: readonly DailyForecast[], input: OptimizeInput): FundingAnalysisDay[] {
  const preview = input.horizonDays;
  const end = addCalendarDays(input.asOfDate, preview);
  return forecast
    .filter((day) => day.date <= end)
    .map((day) => ({
      date: day.date,
      checkingClosingCents: day.checkingClosingCents,
      savingsClosingCents: day.savingsClosingCents,
    }));
}

function candidateForecast(
  plan: FundingPlan,
  input: OptimizeInput,
  uncertain: boolean,
): DailyForecast[] {
  if (uncertain) return [];
  return projectDailyBalances({
    ...input,
    plannedActions: plan.actions,
    explainedLane: plan.status === "conditional" ? "conditional" : "protected",
    paymentDateOverrides: overridesFromAssumptions(plan.assumptionIds),
  });
}

function comparisonRows(
  decision: ReturnType<typeof optimizeFunding>,
  input: OptimizeInput,
): Map<string, { reasonCodes: readonly StrategyReasonCode[]; facts: readonly string[] }> {
  const map = new Map<
    string,
    { reasonCodes: readonly StrategyReasonCode[]; facts: readonly string[] }
  >();
  try {
    const comparison = compareStrategyCandidates({ decision, snapshot: input });
    for (const row of [...comparison.eligible, ...comparison.rejected]) {
      map.set(row.candidateId, { reasonCodes: row.reasonCodes, facts: row.facts });
    }
  } catch (error) {
    if (!(error instanceof FinanceError) || error.code !== "comparison_invalid") throw error;
  }
  return map;
}

function mapStatus(status: FundingPlan["status"]): FundingAnalysisStatus {
  if (status === "ready") return "feasible";
  if (status === "needs_approval" || status === "conditional") return "needs_approval";
  return "infeasible";
}

function purchaseChange(input: BuildFundingAnalysisInput): ProposedChange {
  if (input.checkout === "debit") {
    return { type: "purchase", paymentMethod: "checking", purchase: input.purchase };
  }
  return {
    type: "purchase",
    paymentMethod: "credit_card",
    purchase: input.purchase,
    ...(input.cardAccountId ? { cardAccountId: input.cardAccountId } : {}),
  };
}

function applyOverrides(
  snapshot: ScenarioSnapshot,
  policy: Policy,
  purchase: PurchaseDraft,
  overrides: FundingAnalysisOverrides,
): { snapshot: ScenarioSnapshot; policy: Policy; purchase: PurchaseDraft } {
  const nextSnapshot: ScenarioSnapshot = {
    ...snapshot,
    accounts: snapshot.accounts.map((account) => ({ ...account })),
    obligations: snapshot.obligations.map((obligation) => ({ ...obligation })),
    inflows: snapshot.inflows.map((inflow) => ({ ...inflow })),
    holdings: (snapshot.holdings ?? []).map((holding) => ({
      ...holding,
      lots: holding.lots.map((lot) => ({ ...lot })),
    })),
    assetPolicies: [...(snapshot.assetPolicies ?? [])],
  };
  const nextPolicy: Policy = { ...policy };
  const nextPurchase: PurchaseDraft = { ...purchase };
  if (overrides.purchaseCents !== undefined) {
    nextPurchase.amountCents = cents(overrides.purchaseCents);
  }
  if (overrides.checkingFloorCents !== undefined) {
    nextPolicy.checkingFloorCents = cents(overrides.checkingFloorCents);
  }
  if (overrides.paycheckDate !== undefined || overrides.paycheckCents !== undefined) {
    const target = earliestUnverified(nextSnapshot.inflows);
    if (!target) {
      throw new FinanceError(
        "invalid_scenario",
        "No unverified inflow can take the paycheck override.",
      );
    }
    nextSnapshot.inflows = nextSnapshot.inflows.map((inflow) => {
      if (inflow.id !== target.id) return inflow;
      const next: Inflow = { ...inflow };
      if (overrides.paycheckDate !== undefined) {
        if (overrides.paycheckDate < nextSnapshot.asOfDate) {
          throw new FinanceError("invalid_scenario", "Paycheck date is before the as-of date.");
        }
        next.expectedOn = overrides.paycheckDate;
      }
      if (overrides.paycheckCents !== undefined) next.amountCents = cents(overrides.paycheckCents);
      return next;
    });
  }
  if (overrides.protectedSymbols !== undefined) {
    const wanted = new Set(overrides.protectedSymbols.map((symbol) => symbol.trim().toUpperCase()));
    nextSnapshot.assetPolicies = (nextSnapshot.assetPolicies ?? []).filter((assetPolicy) => {
      if (assetPolicy.rule !== "never_sell") return true;
      const symbol = assetPolicy.instrumentKey.split(":")[1] ?? "";
      return wanted.has(symbol);
    });
  }
  if (overrides.marketShockPct !== undefined && overrides.marketShockPct !== 0) {
    const lab = LAB_SHOCKS[overrides.marketShockPct];
    if (lab !== undefined) {
      nextSnapshot.stressMarketDrop = lab;
    } else {
      const factor = 1 + overrides.marketShockPct / 100;
      if (!Number.isFinite(factor) || factor <= 0) {
        throw new FinanceError(
          "invalid_scenario",
          "Market shock would wipe out or invert every mark.",
        );
      }
      nextSnapshot.stressMarketDrop = 0;
      nextSnapshot.holdings = scaleHoldings(nextSnapshot.holdings ?? [], factor);
      nextSnapshot.accounts = scaleAccountMarks(nextSnapshot.accounts, nextSnapshot.holdings ?? []);
    }
  }
  return { snapshot: nextSnapshot, policy: nextPolicy, purchase: nextPurchase };
}

function scaleHoldings(holdings: readonly Holding[], factor: number): Holding[] {
  return holdings.map((holding) => {
    const unit = roundHalfAwayFromZero(holding.unitPriceCents * factor);
    const next: Holding = {
      ...holding,
      unitPriceCents: cents(unit),
      lots: holding.lots.map((lot) => ({ ...lot })),
    };
    try {
      next.estimatedMarketValueCents = cents(
        proceedsForQuantity(parseQuantity(holding.units), next.unitPriceCents),
      );
    } catch {
      next.estimatedMarketValueCents = cents(
        roundHalfAwayFromZero(holding.estimatedMarketValueCents * factor),
      );
    }
    return next;
  });
}

function scaleAccountMarks(
  accounts: readonly FinancialAccount[],
  holdings: readonly Holding[],
): FinancialAccount[] {
  return accounts.map((account) => {
    const owned = holdings.filter((holding) => holding.accountId === account.id);
    if (owned.length === 0 || account.marketValueCents === undefined) return account;
    const market = owned.reduce((sum, holding) => sum + holding.estimatedMarketValueCents, 0);
    return { ...account, marketValueCents: cents(market) };
  });
}

function earliestUnverified(inflows: readonly Inflow[]): Inflow | undefined {
  return inflows
    .filter((inflow) => !inflow.verified)
    .sort(
      (left, right) =>
        left.expectedOn.localeCompare(right.expectedOn) || left.id.localeCompare(right.id),
    )[0];
}

function cardAccount(accounts: readonly FinancialAccount[]): FinancialAccount | undefined {
  return accounts
    .filter((account) => account.kind === "credit_card" && account.includedInForecast)
    .sort((left, right) => left.id.localeCompare(right.id))[0];
}

function actionSignature(plan: FundingPlan): string {
  return plan.actions
    .map(
      (action) =>
        `${action.kind}:${action.sourceId}:${action.amountCents}:${action.expectedSettlementOn}`,
    )
    .join("|");
}

function flowId(index: number): string {
  return `flow-${index}`;
}

function markerId(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 81);
  if (ID_PATTERN.test(cleaned)) return cleaned;
  return "mk-event";
}

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "Purchase";
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function uniqueClip(values: readonly string[], max: number): string[] {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const value of values) {
    const next = clip(value, max);
    if (seen.has(next)) continue;
    seen.add(next);
    rows.push(next);
  }
  return rows;
}

function finish(analysis: unknown): FundingAnalysis {
  const parsed = fundingAnalysisSchema.safeParse(analysis);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 4)
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new FinanceError(
      "invalid_scenario",
      `Funding analysis did not match its view model. ${detail}`.slice(0, 500),
    );
  }
  return parsed.data;
}
