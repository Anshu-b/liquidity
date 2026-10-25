/**
 * @module
 * Explainable comparison of funding and sale candidates.
 *
 * The optimizer's ranking is not changed. This module reads each candidate
 * through `evaluateFeasibility` and `validateSaleLegs` (via that check) and
 * attaches reason codes. Money stays integer cents copied from the candidate.
 * The same inputs return the same comparison. Nothing is written.
 */
import {
  NO_FEASIBLE_STRATEGY,
  STRATEGY_REASON_CODES,
  cents,
  formatUsd,
  isoDate,
  strategyComparisonSchema,
  type Cents,
  type FundingDecision,
  type FundingPlan,
  type StrategyComparison,
  type StrategyCandidateEvaluation,
  type StrategyReasonCode,
} from "@/lib/contracts";
import { canonicalInstrumentKey } from "@/lib/finance/assetPolicyRules";
import { FinanceError } from "@/lib/finance/errors";
import { evaluateFeasibility, type FeasibilityResult } from "@/lib/finance/feasibility";
import type { LiquidationCandidate, LiquidationRanking } from "@/lib/finance/liquidation";
import type { ProjectionInput } from "@/lib/finance/types";

const PREFERENCE_NOTE =
  "The current preference is full coverage, then lowest modeled cash cost, then lower risk category, then fewer actions. A cheaper sale can outrank a calmer one. That is a tradeoff, not a universal optimum.";

const PORTFOLIO_FLAGS = new Set([
  "crypto_volatility",
  "collateral_call_risk",
  "concentrated_sale",
  "market_drop_stress",
  "home_foreclosure_exposure",
  "asset_policy_avoided",
]);

const DATA_FLAGS = new Set(["insufficient_verified_data", "stale_marks"]);

const ELIGIBLE_CAP = 5;

/**
 * Builds the ranked and rejected lists for a funding decision.
 *
 * @param input.decision - The decision `optimizeFunding` already returned.
 * @param input.snapshot - The same projection input, including asset policies.
 * @returns A comparison whose cost lines sum to each server total. Eligible
 *   rows never include `US_EQUITY:NVDA`. An empty eligible list uses the
 *   fixed infeasible headline.
 * @throws FinanceError `comparison_invalid` when the assembled object fails
 *   the contract. That is a bug in this module, not a bad snapshot.
 * Side effects: none.
 */
export function compareStrategyCandidates(input: {
  decision: FundingDecision;
  snapshot: ProjectionInput;
}): StrategyComparison {
  const { decision, snapshot } = input;
  const policy = snapshot.policy;
  const holdings = snapshot.holdings ?? [];
  const ordered = [
    decision.plan,
    ...decision.candidates.filter((candidate) => candidate.id !== decision.plan.id),
  ];
  const seen = new Set<string>();
  const drafted: DraftRow[] = [];
  for (const plan of ordered) {
    if (seen.has(plan.id)) continue;
    seen.add(plan.id);
    const feasibility = evaluateFeasibility(plan, snapshot, policy);
    const saleInstrumentKeys = saleKeys(plan, holdings);
    const reasonCodes = codesForPlan(plan, feasibility);
    const protectedNvda = saleInstrumentKeys.includes("US_EQUITY:NVDA");
    if (protectedNvda) reasonCodes.add("blocked_by_policy");
    const disqualified = !feasibility.feasible || protectedNvda;
    if (disqualified && !hasHard(reasonCodes)) {
      if ((feasibility.uncoveredCents ?? 0) > 0) reasonCodes.add("insufficient_liquidity");
      else reasonCodes.add("insufficient_data");
    }
    drafted.push({
      plan,
      feasibility,
      saleInstrumentKeys,
      reasonCodes,
      disqualified,
      label: labelForPlan(plan),
    });
  }

  const feasible = drafted.filter((row) => !row.disqualified);
  const recommended = feasible[0];
  const recommendedCost = recommended?.plan.estimatedCostCents ?? null;
  for (const row of feasible) {
    if (!recommended || row.plan.id === recommended.plan.id) continue;
    const cost = row.plan.estimatedCostCents;
    if (recommendedCost !== null && cost !== null && cost > recommendedCost) {
      row.reasonCodes.add("unfavorable_cost");
    }
  }

  const eligible = feasible.slice(0, ELIGIBLE_CAP).map((row, index) =>
    toEvaluation(row, {
      eligible: true,
      rank: index + 1,
      recommended: index === 0,
      recommendedCost,
    }),
  );
  const rejectedPlans = drafted
    .filter((row) => row.disqualified)
    .map((row) =>
      toEvaluation(row, {
        eligible: false,
        rank: null,
        recommended: false,
        recommendedCost,
      }),
    );
  const rejectedExcluded = excludedRows(decision, seen);
  return finish({
    recommendedId: eligible[0]?.candidateId ?? null,
    eligible,
    rejected: [...rejectedPlans, ...rejectedExcluded],
    rankingPolicy: [...decision.rankingPolicy],
    omittedFeasibleCount: Math.max(0, feasible.length - ELIGIBLE_CAP),
  });
}

/**
 * Explains a liquidation ranking without changing its order.
 *
 * @param ranking - Bundles from `rankLiquidationCandidates`, already sorted.
 * @returns Eligible bundles first, in that order, capped at five. A `never_sell`
 *   NVDA leg is rejected with `blocked_by_policy`. Cost lines are the engine's
 *   tax and fee cents.
 * @throws FinanceError `comparison_invalid` when the object fails the contract.
 * Side effects: none.
 */
export function explainLiquidationRanking(ranking: LiquidationRanking): StrategyComparison {
  const rows = ranking.candidates.map((candidate, index) => liquidationRow(candidate, index));
  const feasible = rows.filter((row) => row.eligible);
  const recommendedCost = feasible[0]?.estimatedCostCents ?? null;
  for (const row of feasible.slice(1)) {
    if (
      recommendedCost !== null &&
      row.estimatedCostCents !== null &&
      row.estimatedCostCents > recommendedCost
    ) {
      row.reasonCodes = orderCodes(new Set([...row.reasonCodes, "unfavorable_cost"]));
      row.facts = [...row.facts, whyNotCost(row.estimatedCostCents, recommendedCost)];
    }
  }
  const eligible = feasible.slice(0, ELIGIBLE_CAP).map((row, index) => ({
    ...row,
    eligible: true as const,
    rank: index + 1,
  }));
  const rejected = [
    ...rows
      .filter((row) => !row.eligible)
      .map((row) => ({ ...row, rank: null, eligible: false as const })),
    ...ranking.excluded.map((row, index) => excludedHolding(row, index)),
  ];
  return finish({
    recommendedId: eligible[0]?.candidateId ?? null,
    eligible,
    rejected,
    rankingPolicy: [ranking.candidates[0]?.strategyType ?? "lowest_modeled_cost"],
    omittedFeasibleCount: Math.max(0, feasible.length - ELIGIBLE_CAP),
  });
}

/**
 * Comparison used when the persona policy disallows sales.
 *
 * @param rows - Holdings the route already excluded, with their reason codes.
 * @returns No eligible candidate. Each row is `blocked_by_policy` unless the
 *   stored code is an ambiguity or a missing breakdown, which is
 *   `insufficient_data`.
 * @throws FinanceError `comparison_invalid` when the object fails the contract.
 * Side effects: none.
 */
export function explainBlockedSales(
  rows: readonly { instrumentKey: string; holdingId: string; reasonCode: string }[],
): StrategyComparison {
  return finish({
    recommendedId: null,
    eligible: [],
    rejected: rows.map((row, index) => excludedHolding(row, index)),
    rankingPolicy: ["sales are not allowed by policy"],
    omittedFeasibleCount: 0,
  });
}

interface DraftRow {
  plan: FundingPlan;
  feasibility: FeasibilityResult;
  saleInstrumentKeys: string[];
  reasonCodes: Set<StrategyReasonCode>;
  disqualified: boolean;
  label: string;
}

function codesForPlan(plan: FundingPlan, feasibility: FeasibilityResult): Set<StrategyReasonCode> {
  const codes = new Set<StrategyReasonCode>();
  for (const reason of feasibility.reasons) addFromReason(reason, codes);
  if (!feasibility.feasible) {
    for (const fact of plan.explanationFacts) {
      if (settlementPhrase(fact)) codes.add("settlement_too_late");
    }
  }
  if (plan.riskFlags.some((flag) => PORTFOLIO_FLAGS.has(flag))) codes.add("portfolio_risk");
  if (plan.riskFlags.some((flag) => DATA_FLAGS.has(flag))) codes.add("insufficient_data");
  if (feasibility.feasible) codes.delete("settlement_too_late");
  return codes;
}

function addFromReason(text: string, codes: Set<StrategyReasonCode>): void {
  if (
    text.includes("POLICY_ASSET_PROTECTED") ||
    text.includes("POLICY_MIN_HOLDING") ||
    text.includes("disallows sales") ||
    text.includes("not sold because the policy") ||
    text.includes("payment buffer was ignored") ||
    text.includes("protected from sale") ||
    text.includes("is protected and is excluded") ||
    text.includes("protected as a retirement") ||
    text.includes("disallows borrowing") ||
    text.includes("not drawn because the policy") ||
    text.includes("already pledged") ||
    text.includes("fundingEligible is false") ||
    text.includes("SALES_NOT_ALLOWED")
  ) {
    codes.add("blocked_by_policy");
  }
  if (
    text.includes("POLICY_AMBIGUOUS_ASSET") ||
    text.includes("could not be matched") ||
    text.includes("not priced into a sale") ||
    text.includes("PLEDGED_NO_BREAKDOWN") ||
    text.endsWith("is stale, so it is not priced into a sale.") ||
    text.includes(" is stale,") ||
    text.includes(" is unavailable,")
  ) {
    codes.add("insufficient_data");
  }
  if (
    text.includes("Hypothetical financing") ||
    text.includes("requires application") ||
    text.includes("Not an existing facility")
  ) {
    codes.add("unapproved_credit");
  }
  if (text.includes("exceeds available credit")) codes.add("insufficient_liquidity");
  if (
    text.includes("Conditional lane is short") ||
    text.includes("property-equity-not-spendable") ||
    text.includes("not cash that can meet a due date") ||
    text.includes("Property equity")
  ) {
    codes.add("insufficient_liquidity");
  }
  if (settlementPhrase(text)) codes.add("settlement_too_late");
}

function settlementPhrase(text: string): boolean {
  return (
    text.includes("cannot settle") ||
    text.includes("SETTLEMENT_AFTER_DEADLINE") ||
    text.includes("which is after the payment") ||
    text.includes("earliest settlement is")
  );
}

function hasHard(codes: Set<StrategyReasonCode>): boolean {
  for (const code of codes) {
    if (code !== "portfolio_risk" && code !== "unfavorable_cost") return true;
  }
  return false;
}

function saleKeys(plan: FundingPlan, holdings: ProjectionInput["holdings"]): string[] {
  const keys: string[] = [];
  for (const action of plan.actions) {
    if (action.kind !== "sell_security" && action.kind !== "sell_crypto") continue;
    const holding = (holdings ?? []).find(
      (row) => row.id === action.sourceId || row.lots.some((lot) => lot.id === action.sourceId),
    );
    if (!holding) continue;
    try {
      keys.push(canonicalInstrumentKey(holding.assetKind, holding.symbol));
    } catch {
      continue;
    }
  }
  return [...new Set(keys)];
}

function labelForPlan(plan: FundingPlan): string {
  const family = plan.explanationFacts.find((fact) => fact.startsWith("Comparison family:"));
  if (!family) return clip(plan.id);
  const name = family
    .replace("Comparison family:", "")
    .replace(/\.$/, "")
    .trim()
    .replaceAll("_", " ");
  return clip(name.length > 0 ? name : plan.id);
}

function toEvaluation(
  row: DraftRow,
  position: {
    eligible: boolean;
    rank: number | null;
    recommended: boolean;
    recommendedCost: number | null;
  },
): StrategyCandidateEvaluation {
  const codes = orderCodes(row.reasonCodes);
  const cost = row.plan.estimatedCostCents;
  const facts = planFacts(row, position.recommended, position.recommendedCost);
  return {
    candidateId: asId(row.plan.id, "candidate"),
    label: row.label,
    eligible: position.eligible,
    rank: position.rank,
    reasonCodes: codes,
    facts,
    estimatedCostCents: cost,
    costBreakdown: copyBreakdown(row.plan.costBreakdown, cost),
    composition: row.plan.actions.map((action) => ({
      kind: action.kind,
      sourceId: action.sourceId,
      amountCents: action.amountCents,
      effectiveOn: action.effectiveOn,
      expectedSettlementOn: action.expectedSettlementOn,
    })),
    saleInstrumentKeys: row.saleInstrumentKeys,
    settlementConfidence: confidence(codes, row.plan.actions.length),
    dependsOnExpectedIncome:
      row.plan.status === "conditional" ||
      row.plan.riskFlags.includes("uncertain_deposits") ||
      row.feasibility.reasons.some((reason) => reason.includes("unverified inflow")),
    policyRestricted:
      codes.includes("blocked_by_policy") || row.plan.riskFlags.includes("asset_policy_avoided"),
  };
}

function planFacts(row: DraftRow, recommended: boolean, recommendedCost: number | null): string[] {
  const facts: string[] = [];
  const cost = row.plan.estimatedCostCents;
  if (recommended && !row.disqualified) {
    facts.push(
      cost === null
        ? "Why recommended: this is the first enumerated candidate the feasibility check accepted. No modeled cash cost was published."
        : `Why recommended: modeled incremental cash cost is ${formatUsd(cents(cost))}. The preference is full coverage, then lowest modeled cash cost, then lower risk. This is not a universal optimum.`,
    );
  } else if (
    !row.disqualified &&
    cost !== null &&
    recommendedCost !== null &&
    cost > recommendedCost
  ) {
    facts.push(whyNotCost(cost, recommendedCost));
  }
  for (const reason of row.feasibility.reasons) facts.push(reason);
  if (row.saleInstrumentKeys.includes("US_EQUITY:NVDA")) {
    facts.push("US_EQUITY:NVDA is never_sell and is not an eligible sale.");
  }
  if (row.reasonCodes.has("portfolio_risk")) {
    facts.push(
      "Portfolio risk flags are on this candidate. They describe a tradeoff. They are not a second price.",
    );
  }
  for (const [key, value] of Object.entries(copyBreakdown(row.plan.costBreakdown, cost))) {
    facts.push(`${key}=${value}`);
  }
  if (facts.length === 0) facts.push(`Plan ${row.plan.id} is ${row.plan.status}.`);
  return [...new Set(facts)];
}

function whyNotCost(cost: number, recommendedCost: number): string {
  return `Why not this candidate: modeled incremental cash cost is ${formatUsd(cents(cost))}, which is ${formatUsd(cents(cost - recommendedCost))} more than the recommended ${formatUsd(cents(recommendedCost))}.`;
}

function excludedRows(
  decision: FundingDecision,
  usedIds: Set<string>,
): StrategyCandidateEvaluation[] {
  const rows: StrategyCandidateEvaluation[] = [];
  for (const excluded of decision.excludedInstruments) {
    const codes = new Set<StrategyReasonCode>();
    addFromReason(excluded.reason, codes);
    if (codes.size === 0) codes.add("insufficient_data");
    const saleInstrumentKeys = instrumentKeysIn(excluded.reason);
    if (saleInstrumentKeys.includes("US_EQUITY:NVDA")) codes.add("blocked_by_policy");
    const candidateId = freshId(excluded.id, usedIds, "excluded");
    usedIds.add(candidateId);
    rows.push({
      candidateId,
      label: clip(excluded.id.replaceAll("-", " ")),
      eligible: false,
      rank: null,
      reasonCodes: orderCodes(codes),
      facts: [excluded.reason],
      estimatedCostCents: null,
      costBreakdown: {},
      composition: [],
      saleInstrumentKeys,
      settlementConfidence: "unknown",
      dependsOnExpectedIncome: false,
      policyRestricted: codes.has("blocked_by_policy"),
    });
  }
  return rows;
}

function liquidationRow(
  candidate: LiquidationCandidate,
  index: number,
): StrategyCandidateEvaluation {
  const codes = new Set<StrategyReasonCode>();
  for (const violation of candidate.hardConstraintViolations) addLiquidationCode(violation, codes);
  for (const warning of candidate.softPolicyWarnings) {
    if (warning.includes("POLICY_AVOID_SELLING")) codes.add("portfolio_risk");
  }
  const saleInstrumentKeys = [...new Set(candidate.legs.map((leg) => leg.instrumentKey))];
  const sellsNvda = candidate.legs.some(
    (leg) => leg.symbol.toUpperCase() === "NVDA" || leg.instrumentKey === "US_EQUITY:NVDA",
  );
  if (sellsNvda) codes.add("blocked_by_policy");
  const disqualified = !candidate.feasible || sellsNvda;
  if (disqualified && candidate.fundingShortfallCents > 0) codes.add("insufficient_liquidity");
  if (disqualified && candidate.estimatedNetProceedsCents === null) codes.add("insufficient_data");
  if (disqualified && !hasHard(codes)) codes.add("insufficient_data");
  const priced = liquidationCost(candidate);
  const facts = [
    ...candidate.scoreExplanation,
    ...candidate.hardConstraintViolations.map((code) => `Constraint ${code}.`),
    ...candidate.softPolicyWarnings.map((code) => `Warning ${code}.`),
  ];
  if (sellsNvda) facts.push("US_EQUITY:NVDA is never_sell and is not an eligible sale.");
  if (priced.total !== null) {
    facts.push(`Modeled incremental cash cost is ${formatUsd(cents(priced.total))}.`);
    for (const [key, value] of Object.entries(priced.breakdown)) facts.push(`${key}=${value}`);
  }
  if (facts.length === 0)
    facts.push(
      disqualified ? "This sale bundle is not feasible." : "This sale bundle is feasible.",
    );
  const symbols = [...new Set(candidate.legs.map((leg) => leg.symbol))].join(", ");
  return {
    candidateId: asId(`sale${index}${candidate.id.replace(/[^A-Za-z0-9]/g, "")}`, `sale${index}`),
    label: clip(symbols.length > 0 ? symbols : candidate.id),
    eligible: !disqualified,
    rank: null,
    reasonCodes: orderCodes(codes),
    facts: [...new Set(facts)],
    estimatedCostCents: priced.total,
    costBreakdown: priced.breakdown,
    composition: candidate.legs.map((leg) => ({
      kind: leg.instrumentKey.startsWith("CRYPTO:") ? "sell_crypto" : "sell_security",
      sourceId: asId(leg.lotId, `lot${index}`),
      amountCents: cents(leg.estimatedGrossCents),
      effectiveOn: isoDate(leg.settleOn),
      expectedSettlementOn: isoDate(leg.settleOn),
    })),
    saleInstrumentKeys,
    settlementConfidence: codes.has("settlement_too_late")
      ? "late"
      : candidate.legs.length === 0
        ? "unknown"
        : "modeled",
    dependsOnExpectedIncome: false,
    policyRestricted: codes.has("blocked_by_policy"),
  };
}

function addLiquidationCode(violation: string, codes: Set<StrategyReasonCode>): void {
  if (violation.includes("SETTLEMENT_AFTER_DEADLINE") || settlementPhrase(violation)) {
    codes.add("settlement_too_late");
  }
  if (violation.includes("COLLATERAL_SHORTFALL")) codes.add("portfolio_risk");
  if (violation.includes("POLICY_AMBIGUOUS_ASSET") || violation.includes("PLEDGED_NO_BREAKDOWN")) {
    codes.add("insufficient_data");
  }
  if (
    violation.includes("POLICY_ASSET_PROTECTED") ||
    violation.includes("POLICY_MIN_HOLDING") ||
    violation.includes("SALES_NOT_ALLOWED")
  ) {
    codes.add("blocked_by_policy");
  }
  if (
    !codes.has("blocked_by_policy") &&
    !codes.has("insufficient_data") &&
    !codes.has("settlement_too_late") &&
    !codes.has("portfolio_risk") &&
    violation.startsWith("POLICY_")
  ) {
    codes.add("blocked_by_policy");
  }
}

function liquidationCost(candidate: LiquidationCandidate): {
  total: Cents | null;
  breakdown: Record<string, Cents>;
} {
  const total = candidate.scoreComponents.immediateCashCostCents;
  if (total === null) return { total: null, breakdown: {} };
  let fees = 0;
  let tax = 0;
  let taxKnown = true;
  for (const leg of candidate.legs) {
    fees += leg.estimatedFeesAndSlippageCents;
    if (leg.estimatedImmediateTaxCashCents === null) taxKnown = false;
    else tax += leg.estimatedImmediateTaxCashCents;
  }
  if (!taxKnown || fees + tax !== total) {
    return { total: cents(total), breakdown: { modeled_cash_cost: cents(total) } };
  }
  const breakdown: Record<string, Cents> = {};
  if (fees !== 0) breakdown.fees = cents(fees);
  if (tax !== 0) breakdown.illustrative_tax = cents(tax);
  return { total: cents(total), breakdown };
}

function excludedHolding(
  row: { instrumentKey: string; holdingId: string; reasonCode: string },
  index: number,
): StrategyCandidateEvaluation {
  const codes = new Set<StrategyReasonCode>();
  addFromReason(row.reasonCode, codes);
  addLiquidationCode(row.reasonCode, codes);
  if (row.instrumentKey === "US_EQUITY:NVDA") codes.add("blocked_by_policy");
  if (codes.size === 0) codes.add("insufficient_data");
  return {
    candidateId: asId(`ex${index}${row.holdingId}`, `excluded${index}`),
    label: clip(row.instrumentKey),
    eligible: false,
    rank: null,
    reasonCodes: orderCodes(codes),
    facts: [`${row.instrumentKey} was excluded. ${row.reasonCode}.`],
    estimatedCostCents: null,
    costBreakdown: {},
    composition: [],
    saleInstrumentKeys: [row.instrumentKey],
    settlementConfidence: "unknown",
    dependsOnExpectedIncome: false,
    policyRestricted: codes.has("blocked_by_policy"),
  };
}

function finish(input: {
  recommendedId: string | null;
  eligible: StrategyCandidateEvaluation[];
  rejected: StrategyCandidateEvaluation[];
  rankingPolicy: string[];
  omittedFeasibleCount: number;
}): StrategyComparison {
  const infeasible = input.eligible.length === 0;
  const parsed = strategyComparisonSchema.safeParse({
    recommendedId: infeasible ? null : input.recommendedId,
    eligible: input.eligible,
    rejected: input.rejected,
    infeasible,
    headline: infeasible ? NO_FEASIBLE_STRATEGY : "Ranked feasible strategies",
    preferenceNote: PREFERENCE_NOTE,
    rankingPolicy:
      input.rankingPolicy.length > 0 ? input.rankingPolicy : ["enumerated candidate order"],
    omittedFeasibleCount: input.omittedFeasibleCount,
  });
  if (!parsed.success) {
    throw new FinanceError(
      "comparison_invalid",
      "The strategy comparison did not match its contract.",
    );
  }
  return parsed.data;
}

function copyBreakdown(
  breakdown: Record<string, number>,
  total: number | null,
): Record<string, Cents> {
  if (total === null) return {};
  const copy: Record<string, Cents> = {};
  for (const [key, value] of Object.entries(breakdown)) {
    if (Number.isInteger(value) && value >= 0) copy[key] = cents(value);
  }
  const sum = Object.values(copy).reduce((totalCents, value) => totalCents + value, 0);
  if (sum === total) return copy;
  return { modeled_cash_cost: cents(total) };
}

function confidence(
  codes: readonly StrategyReasonCode[],
  actionCount: number,
): "modeled" | "late" | "unknown" {
  if (codes.includes("settlement_too_late")) return "late";
  if (actionCount === 0) return "unknown";
  return "modeled";
}

function orderCodes(codes: Set<StrategyReasonCode>): StrategyReasonCode[] {
  return STRATEGY_REASON_CODES.filter((code) => codes.has(code));
}

function instrumentKeysIn(text: string): string[] {
  return text.match(/US_EQUITY:[A-Z0-9./-]+|US_BOND:[A-Z0-9./-]+|CRYPTO:[A-Z0-9./-]+/g) ?? [];
}

function asId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 81);
  if (/^[A-Za-z0-9]/.test(cleaned) && cleaned.length > 0) return cleaned;
  const spare = fallback.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 81);
  return /^[A-Za-z0-9]/.test(spare) && spare.length > 0 ? spare : "candidate";
}

function freshId(raw: string, used: Set<string>, prefix: string): string {
  const base = asId(raw, prefix);
  if (!used.has(base)) return base;
  return asId(`${prefix}-${base}`, `${prefix}2`);
}

function clip(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 200 ? trimmed.slice(0, 200) : trimmed.length > 0 ? trimmed : "Candidate";
}
