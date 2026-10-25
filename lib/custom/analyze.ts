/**
 * @module
 * Plans a custom situation with `optimizeFunding`.
 *
 * The same inputs always produce the same view. There is no branch on a
 * particular dollar amount. An infeasible plan reports the engine shortfall
 * and is not described as funded, safe, or approved.
 */
import type { FundingPlan } from "@/lib/contracts";
import { evaluateFeasibility, optimizeFunding } from "@/lib/finance";
import { FinanceError } from "@/lib/finance/errors";
import { applyRatio } from "@/lib/finance/money";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import { paymentDate } from "@/lib/finance/simulate";
import { compileSituation, type CompiledSituation, type SourceLabel } from "@/lib/custom/compile";
import {
  customSituationSchema,
  customViewSchema,
  formatScenarioDate,
  scenarioAsOf,
  situationIssues,
  wholeDollars,
  type CustomSituation,
  type CustomView,
  type FieldIssue,
} from "@/lib/custom/situation";

const BANNED = /\b(funded|safe|approved)\b/i;
const COST_LABELS: Record<string, string> = {
  forgone_savings_yield: "Forgone yield",
  loan_interest: "Interest",
  capital_gains_tax: "Estimated tax",
  card_interest: "Card interest",
};

/** A view, or field errors the form can show. */
export type CustomAnalyzeResult =
  { ok: true; view: CustomView } | { ok: false; error: string; fields: FieldIssue[] };

/**
 * Runs the optimizer for one situation.
 *
 * @param raw - A request body with `situation` and optional `marketShock` of `0` or `0.25`.
 * @returns The results view. `ok: false` when Zod rejects the input or the ledger cannot be projected.
 *   Infeasible plans set `feasible` false and `shortfallCents` to a positive cent amount when the engine reports a gap.
 * @throws Nothing for invalid input or `FinanceError`. Unexpected defects still throw.
 * Side effects: none.
 */
export function analyzeCustomSituation(raw: unknown): CustomAnalyzeResult {
  const wrapper = unwrap(raw);
  if (!wrapper.ok) return wrapper.failure;
  const issues = situationIssues(wrapper.situation);
  if (issues.length > 0) {
    return { ok: false, error: "Check the highlighted fields.", fields: issues };
  }
  try {
    const calm = plan(wrapper.situation, 0);
    const view =
      wrapper.marketShock === 0.25 ? withStress(calm, plan(wrapper.situation, 0.25)) : calm;
    return { ok: true, view: customViewSchema.parse(view) };
  } catch (error) {
    if (error instanceof FinanceError) {
      return {
        ok: false,
        error: "Those inputs cannot be planned. Adjust the dates or amounts and try again.",
        fields: [],
      };
    }
    throw error;
  }
}

function unwrap(
  raw: unknown,
):
  | { ok: true; situation: CustomSituation; marketShock: 0 | 0.25 }
  | { ok: false; failure: CustomAnalyzeResult & { ok: false } } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      failure: { ok: false, error: "The request body must be an object.", fields: [] },
    };
  }
  const body = raw as { situation?: unknown; marketShock?: unknown };
  if (body.marketShock !== undefined && body.marketShock !== 0 && body.marketShock !== 0.25) {
    return {
      ok: false,
      failure: {
        ok: false,
        error: "The market drop is either 0 or 25%.",
        fields: [{ path: "marketShock", message: "Choose no drop, or a 25% drop." }],
      },
    };
  }
  const parsed = customSituationSchema.safeParse(body.situation);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        ok: false,
        error: "Check the highlighted fields.",
        fields: situationIssues(body.situation),
      },
    };
  }
  return {
    ok: true,
    situation: parsed.data,
    marketShock: body.marketShock === 0.25 ? 0.25 : 0,
  };
}

function plan(situation: CustomSituation, marketShock: 0 | 0.25): CustomView {
  const compiled = compileSituation(situation, marketShock);
  const name = displayName(situation.personaName);
  if (compiled.obligationCount === 0) {
    return idleView(name, balanceSheetCents(situation, marketShock), marketShock === 0.25);
  }
  const decision = optimizeFunding(compiled.input);
  const feasibility = evaluateFeasibility(decision.plan, compiled.input, compiled.input.policy);
  const feasible = feasibility.feasible;
  const conditional = feasible && !feasibility.protectedFeasible;
  const shortfallCents = feasible
    ? null
    : shortfall(feasibility.uncoveredCents, compiled.purchaseCents, decision.plan);
  const usesSale = decision.plan.actions.some((action) => action.kind.startsWith("sell_"));
  const usesBorrowing = decision.plan.actions.some(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  const usesCash = decision.plan.actions.some(
    (action) => action.kind === "checking_cash" || action.kind === "savings_transfer",
  );
  const addedCosts = feasible
    ? Object.entries(decision.plan.costBreakdown)
        .filter(([, value]) => value > 0)
        .map(([key, value]) => ({
          label: COST_LABELS[key] ?? "Other modeled cost",
          cents: value,
        }))
    : [];
  const addedCents = feasible ? decision.plan.estimatedCostCents : null;
  const totalCents = feasible && addedCents !== null ? compiled.purchaseCents + addedCents : null;
  const legs = movementLegs(decision.plan, compiled, feasible, conditional);
  const label = mixLabel(decision.plan);
  const asOf = scenarioAsOf();
  const netWorthCents = balanceSheetCents(situation, marketShock);
  const paysFromCheckingToday =
    legs.length > 0 &&
    legs.every((leg) => leg.kind === "cash" && leg.label === "Checking" && leg.iso === asOf);
  return {
    requestId: decision.plan.id,
    personaName: name,
    asOfLabel: formatScenarioDate(asOf),
    idle: false,
    feasible,
    conditional,
    headline: headline(name, feasible, conditional, usesSale, usesBorrowing, shortfallCents, legs),
    recommendation: recommendation({
      feasible,
      conditional,
      purchaseCents: compiled.purchaseCents,
      netWorthCents,
      shortfallCents,
      addedCents,
      usesSale,
      usesBorrowing,
      usesCash,
      income: legs.some((leg) => leg.kind === "income"),
      paysFromCheckingToday,
      sources: sourcePhrase(legs),
    }),
    purchaseCents: compiled.purchaseCents,
    targetLabel: feasible ? billLabel(compiled.dueLines) : "Still short",
    targetCents: feasible ? compiled.purchaseCents : (shortfallCents ?? compiled.purchaseCents),
    dueLines: compiled.dueLines,
    netWorthCents,
    shortfallCents,
    addedCosts,
    addedCents,
    totalCents,
    flows: toFlows(legs),
    timeline: toTimeline(legs),
    alternatives: alternatives(decision.candidates, decision.plan),
    stressActive: marketShock === 0.25,
    stressNote: null,
    usesSale,
    usesBorrowing,
    mixLabel: label,
    disclaimer: "Proposed only. Nothing on this screen moves money.",
    developer: {
      status: decision.plan.status,
      planId: decision.plan.id,
      facts: decision.plan.explanationFacts
        .filter((fact) => !BANNED.test(fact))
        .map((fact) => (fact.length > 500 ? `${fact.slice(0, 497)}...` : fact))
        .slice(0, 40),
    },
  };
}

function withStress(calm: CustomView, stressed: CustomView): CustomView {
  const changed =
    calm.recommendation !== stressed.recommendation ||
    calm.shortfallCents !== stressed.shortfallCents ||
    calm.usesSale !== stressed.usesSale ||
    calm.usesBorrowing !== stressed.usesBorrowing ||
    calm.totalCents !== stressed.totalCents;
  return {
    ...stressed,
    stressActive: true,
    stressNote: changed
      ? "The 25% drop changed the recommendation."
      : "The 25% drop did not change the recommendation.",
  };
}

function idleView(name: string, netWorthCents: number, stressActive: boolean): CustomView {
  return {
    requestId: "custom-idle",
    personaName: name,
    asOfLabel: formatScenarioDate(scenarioAsOf()),
    idle: true,
    feasible: false,
    conditional: false,
    headline: "Add an expense to see a plan.",
    recommendation: "The engine runs when there is an amount due.",
    purchaseCents: 0,
    targetLabel: "Bills",
    targetCents: 0,
    dueLines: [],
    netWorthCents,
    shortfallCents: null,
    addedCosts: [],
    addedCents: null,
    totalCents: null,
    flows: [],
    timeline: [],
    alternatives: [],
    stressActive,
    stressNote: null,
    usesSale: false,
    usesBorrowing: false,
    mixLabel: "Cash only",
    disclaimer: "Proposed only. Nothing on this screen moves money.",
    developer: { status: "idle", planId: "custom-idle", facts: [] },
  };
}

function shortfall(uncovered: number | null, purchaseCents: number, plan: FundingPlan): number {
  if (uncovered !== null && uncovered > 0) return uncovered;
  const raised = plan.actions.reduce((sum, action) => sum + action.amountCents, 0);
  const gap = purchaseCents - raised;
  if (gap > 0) return gap;
  return purchaseCents > 0 ? purchaseCents : 0;
}

function headline(
  name: string,
  feasible: boolean,
  conditional: boolean,
  usesSale: boolean,
  usesBorrowing: boolean,
  shortfallCents: number | null,
  legs: readonly Leg[],
): string {
  if (!feasible) {
    const gap = shortfallCents !== null ? ` The shortfall is ${wholeDollars(shortfallCents)}.` : "";
    return `${name} cannot cover this.${gap}`;
  }
  if (!usesSale && !usesBorrowing) {
    return conditional
      ? `${name} can pay this from ${sourcePhrase(legs)}.`
      : `${name} can pay this from cash.`;
  }
  if (usesBorrowing && !usesSale) return `${name} can cover this by borrowing against assets.`;
  if (usesSale && !usesBorrowing) return `${name} can cover this by selling investments.`;
  return `${name} can cover this with cash, a sale, and borrowing.`;
}

function recommendation(input: {
  feasible: boolean;
  conditional: boolean;
  purchaseCents: number;
  netWorthCents: number;
  shortfallCents: number | null;
  addedCents: number | null;
  usesSale: boolean;
  usesBorrowing: boolean;
  usesCash: boolean;
  income: boolean;
  paysFromCheckingToday: boolean;
  sources: string;
}): string {
  if (!input.feasible) {
    const available = Math.max(0, input.netWorthCents);
    const unpaid = input.shortfallCents ?? input.purchaseCents;
    return `Everything available, ${wholeDollars(available)}, would still leave ${wholeDollars(unpaid)} unpaid.`;
  }
  const extra =
    input.addedCents === null
      ? ""
      : ` The modeled extra cost is ${wholeDollars(input.addedCents)}.`;
  const depend =
    input.conditional && input.income && (input.usesSale || input.usesBorrowing)
      ? ` Part of this comes from ${input.sources.replace(/^cash, |^cash and /, "")}.`
      : "";
  if (!input.usesSale && !input.usesBorrowing) {
    if (input.paysFromCheckingToday) {
      return `Pay ${wholeDollars(input.purchaseCents)} from checking today. Leave investments and borrowing alone.${extra}`;
    }
    return `Pay ${wholeDollars(input.purchaseCents)} from ${input.sources}. Leave investments and borrowing alone.${extra}`;
  }
  const bits = [
    input.usesCash || input.income ? "cash" : null,
    input.usesSale ? "a sale of investments" : null,
    input.usesBorrowing ? "borrowing against assets" : null,
  ].filter((bit): bit is string => bit !== null);
  const via = bits.length > 0 ? bits.join(" and ") : "the available accounts";
  return `Use ${via} to cover ${wholeDollars(input.purchaseCents)}.${extra}${depend}`;
}

interface Leg {
  id: string;
  label: string;
  amountCents: number;
  kind: "cash" | "sale" | "borrow" | "income";
  iso: string;
  note: string;
}

/**
 * Explicit engine actions, plus the checking and income the winner uses when
 * those dollars never become a transfer action.
 */
function movementLegs(
  plan: FundingPlan,
  compiled: CompiledSituation,
  feasible: boolean,
  conditional: boolean,
): Leg[] {
  const explicit = explicitLegs(plan, compiled.labels);
  if (!feasible) return explicit;
  const raised = explicit.reduce((sum, leg) => sum + leg.amountCents, 0);
  const gap = compiled.purchaseCents - raised;
  if (gap <= 0) return explicit;
  return [...explicit, ...coverGap(compiled, gap, conditional)];
}

function explicitLegs(plan: FundingPlan, labels: Record<string, SourceLabel>): Leg[] {
  const legs: Leg[] = [];
  for (const action of plan.actions) {
    if (action.amountCents <= 0) continue;
    const known = labels[action.sourceId];
    const kind = known?.kind ?? kindFromAction(action.kind);
    if (!kind) continue;
    legs.push({
      id: action.id,
      label: known?.label ?? fallbackLabel(action.kind),
      amountCents: action.amountCents,
      kind,
      iso: action.expectedSettlementOn,
      note: actionNote(action.kind, action.expectedSettlementOn, scenarioAsOf()),
    });
  }
  return legs;
}

/**
 * Assigns cents the winner covers without a transfer.
 * Checking surplus is spent first. Unverified income is used only when the
 * plan is conditional, and only up to the remaining gap.
 */
function coverGap(compiled: CompiledSituation, gapCents: number, conditional: boolean): Leg[] {
  const snapshot = normalizeSnapshot(compiled.input);
  const timing = { paymentTiming: "buffer" as const };
  const payments = snapshot.obligations
    .filter(
      (obligation) =>
        snapshot.obligationIds.includes(obligation.id) && obligation.status !== "paid",
    )
    .map((obligation) => ({
      id: obligation.id,
      cents: obligation.amountCents,
      iso: paymentDate(snapshot, obligation, timing),
    }))
    .sort((left, right) => left.iso.localeCompare(right.iso) || left.id.localeCompare(right.id));
  const checking = snapshot.accounts.find((account) => account.kind === "checking");
  let checkingLeft = Math.max(
    0,
    (checking?.balanceCents ?? 0) - snapshot.policy.checkingFloorCents,
  );
  const inflows = snapshot.inflows
    .map((inflow) => ({
      id: inflow.id,
      label: inflow.title,
      iso: inflow.receivedOn ?? inflow.expectedOn,
      verified: inflow.verified || inflow.receivedOn !== undefined,
      left: Number(inflow.amountCents),
    }))
    .filter((inflow) => inflow.iso >= snapshot.asOfDate && (conditional || inflow.verified))
    .sort((left, right) => left.iso.localeCompare(right.iso) || left.id.localeCompare(right.id));

  let remaining = gapCents;
  const checkingLegs: Leg[] = [];
  const usedInflows: { id: string; label: string; cents: number; iso: string }[] = [];

  for (const payment of payments) {
    if (remaining <= 0) break;
    let need = Math.min(remaining, payment.cents);
    const fromChecking = Math.min(need, checkingLeft);
    if (fromChecking > 0) {
      checkingLeft -= fromChecking;
      need -= fromChecking;
      remaining -= fromChecking;
      checkingLegs.push({
        id: `checking-${payment.id}`,
        label: "Checking",
        amountCents: fromChecking,
        kind: "cash",
        iso: payment.iso,
        note: payment.iso === snapshot.asOfDate ? "pays the bill today" : "pays the bill",
      });
    }
    for (const inflow of inflows) {
      if (need <= 0 || remaining <= 0) break;
      if (inflow.iso > payment.iso || inflow.left <= 0) continue;
      const take = Math.min(need, inflow.left, remaining);
      inflow.left -= take;
      need -= take;
      remaining -= take;
      const existing = usedInflows.find((row) => row.id === inflow.id);
      if (existing) existing.cents += take;
      else usedInflows.push({ id: inflow.id, label: inflow.label, cents: take, iso: inflow.iso });
    }
  }

  if (remaining > 0 && conditional) {
    for (const inflow of inflows) {
      if (remaining <= 0) break;
      if (inflow.left <= 0) continue;
      const take = Math.min(remaining, inflow.left);
      inflow.left -= take;
      remaining -= take;
      const existing = usedInflows.find((row) => row.id === inflow.id);
      if (existing) existing.cents += take;
      else usedInflows.push({ id: inflow.id, label: inflow.label, cents: take, iso: inflow.iso });
    }
  }
  if (remaining > 0 && !conditional) {
    const iso = payments[0]?.iso ?? snapshot.asOfDate;
    const existing = checkingLegs.find((leg) => leg.iso === iso);
    if (existing) existing.amountCents += remaining;
    else {
      checkingLegs.push({
        id: "checking-on-hand",
        label: "Checking",
        amountCents: remaining,
        kind: "cash",
        iso,
        note: iso === snapshot.asOfDate ? "pays the bill today" : "pays the bill",
      });
    }
  }

  const legs: Leg[] = [...checkingLegs];
  for (const inflow of usedInflows) {
    if (inflow.cents <= 0) continue;
    legs.push({
      id: `income-${inflow.id}`,
      label: inflow.label,
      amountCents: inflow.cents,
      kind: "income",
      iso: inflow.iso,
      note: incomeNote(inflow.label),
    });
  }
  return legs;
}

function toFlows(legs: readonly Leg[]): CustomView["flows"] {
  const grouped: { leg: Leg; end: string; notes: string[] }[] = [];
  for (const leg of legs) {
    const current = grouped.find((row) => row.leg.label === leg.label && row.leg.kind === leg.kind);
    if (!current) {
      grouped.push({ leg: { ...leg }, end: leg.iso, notes: [leg.note] });
      continue;
    }
    current.leg.amountCents += leg.amountCents;
    current.notes.push(leg.note);
    if (leg.iso < current.leg.iso) current.leg.iso = leg.iso;
    if (leg.iso > current.end) current.end = leg.iso;
  }
  return grouped.slice(0, 8).map(({ leg, end, notes }) => ({
    id: leg.id.slice(0, 80),
    label: leg.label,
    amountCents: leg.amountCents,
    kind: leg.kind,
    date: end === leg.iso ? formatScenarioDate(leg.iso) : rangedDate(leg.iso, end),
    note: combinedNote(notes),
  }));
}

function rangedDate(start: string, end: string): string {
  const startLabel = formatScenarioDate(start).replace(/, \d{4}$/, "");
  return `${startLabel}–${formatScenarioDate(end)}`;
}

function toTimeline(legs: readonly Leg[]): CustomView["timeline"] {
  return [...legs]
    .sort((left, right) => left.iso.localeCompare(right.iso) || left.id.localeCompare(right.id))
    .slice(0, 24)
    .map((leg) => ({
      id: leg.id.slice(0, 80),
      date: formatScenarioDate(leg.iso),
      label: leg.label,
      amountCents: leg.amountCents,
      note: leg.note,
    }));
}

function alternatives(
  candidates: readonly FundingPlan[],
  winner: FundingPlan,
): CustomView["alternatives"] {
  const winnerLegs = legSignature(winner);
  const winnerMix = mixLabel(winner);
  const rows: CustomView["alternatives"] = [];
  const seenLegs = new Set<string>();
  const seenTitles = new Set<string>();
  for (const plan of candidates) {
    if (rows.length >= 3) break;
    const legs = legSignature(plan);
    if (legs === winnerLegs || seenLegs.has(legs)) continue;
    if (sameMixAndCost(plan, winner)) continue;
    seenLegs.add(legs);
    let title = titleFor(plan, winner);
    if (seenTitles.has(title)) {
      const hasSavings = plan.actions.some(
        (action) => action.kind === "savings_transfer" && action.amountCents > 0,
      );
      title = hasSavings ? `${title} and savings` : `${title} without savings`;
    }
    if (seenTitles.has(title) || title === winnerMix) continue;
    seenTitles.add(title);
    rows.push({ title, reason: reasonFor(plan, winner) });
  }
  return rows;
}

function legSignature(plan: FundingPlan): string {
  return plan.actions
    .filter((action) => action.amountCents > 0)
    .map((action) => `${action.kind}:${action.sourceId}:${action.amountCents}`)
    .sort()
    .join("|");
}

function sameMixAndCost(plan: FundingPlan, winner: FundingPlan): boolean {
  if (plan.estimatedCostCents === null || winner.estimatedCostCents === null) return false;
  return (
    mixLabel(plan) === mixLabel(winner) && plan.estimatedCostCents === winner.estimatedCostCents
  );
}

function mixLabel(plan: FundingPlan): string {
  const sale = plan.actions.some(
    (action) => action.kind.startsWith("sell_") && action.amountCents > 0,
  );
  const borrow = plan.actions.some(
    (action) =>
      (action.kind === "existing_credit_line" || action.kind === "existing_heloc") &&
      action.amountCents > 0,
  );
  if (sale && borrow) return "Selling and borrowing";
  if (sale) return "Selling investments";
  if (borrow) return "Borrowing against assets";
  return "Cash only";
}

function titleFor(plan: FundingPlan, winner: FundingPlan): string {
  const natural = mixLabel(plan);
  if (natural !== mixLabel(winner)) return natural;
  const savings = sumKind(plan, "savings_transfer");
  const winnerSavings = sumKind(winner, "savings_transfer");
  const borrowed = sumBorrowed(plan);
  if (winnerSavings > 0 && savings === 0 && borrowed > 0) return "Leaving savings in place";
  if (borrowed > 0 && borrowed !== sumBorrowed(winner)) {
    return `Borrowing ${wholeDollars(borrowed)}`;
  }
  if (savings > 0 && savings !== winnerSavings)
    return `Moving ${wholeDollars(savings)} from savings`;
  const checking = sumKind(plan, "checking_cash");
  if (checking > 0 && checking !== sumKind(winner, "checking_cash")) {
    return `Paying ${wholeDollars(checking)} from checking`;
  }
  if (natural === "Borrowing against assets") return "A different borrowing mix";
  if (natural === "Selling investments" || natural === "Selling and borrowing") {
    return "A different sale";
  }
  return "Another mix";
}

function sumKind(plan: FundingPlan, kind: FundingPlan["actions"][number]["kind"]): number {
  return plan.actions
    .filter((action) => action.kind === kind)
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function sumBorrowed(plan: FundingPlan): number {
  return plan.actions
    .filter((action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function reasonFor(plan: FundingPlan, winner: FundingPlan): string {
  const winnerInfeasible = winner.status === "infeasible" || winner.estimatedCostCents === null;
  const planInfeasible = plan.status === "infeasible" || plan.estimatedCostCents === null;
  if (winnerInfeasible) {
    const difference = raisedCents(winner) - raisedCents(plan);
    if (difference > 0) return `It raises ${wholeDollars(difference)} less toward the bill.`;
    if (difference === 0) return "It does not reduce the shortfall.";
    return "It still leaves the bill unpaid.";
  }
  if (planInfeasible) return "It leaves a gap, so it is not the recommendation.";
  if (
    winner.estimatedCostCents !== null &&
    plan.estimatedCostCents !== null &&
    plan.estimatedCostCents > winner.estimatedCostCents
  ) {
    return `The modeled extra cost is ${wholeDollars(plan.estimatedCostCents - winner.estimatedCostCents)} higher.`;
  }
  const sale = plan.actions.some((action) => action.kind.startsWith("sell_"));
  const borrow = plan.actions.some(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  if (sale) return "It sells investments the recommendation keeps.";
  if (borrow) return "It borrows against assets the recommendation leaves alone.";
  if (plan.actions.length > winner.actions.length) {
    return "It uses more steps for the same bills.";
  }
  return "The modeled cost matches, and the ranking prefers the other mix.";
}

function raisedCents(plan: FundingPlan): number {
  return plan.actions.reduce((sum, action) => sum + Math.max(0, action.amountCents), 0);
}

function kindFromAction(kind: string): "cash" | "sale" | "borrow" | null {
  if (kind === "checking_cash" || kind === "savings_transfer") return "cash";
  if (kind.startsWith("sell_")) return "sale";
  if (kind === "existing_credit_line" || kind === "existing_heloc") return "borrow";
  return null;
}

function fallbackLabel(kind: string): string {
  if (kind === "checking_cash") return "Checking";
  if (kind === "savings_transfer") return "Savings";
  if (kind.startsWith("sell_")) return "Sell investments";
  if (kind === "existing_heloc") return "Borrow against property";
  if (kind === "existing_credit_line") return "Borrow against investments";
  return "Other cash move";
}

/**
 * Cash plus holdings, minus card balances.
 * A 25% shock haircuts stock, ETF, and crypto marks with the engine's cent rounding.
 * Property and other assets stay at the entered value. This does not change a funding formula.
 *
 * @param situation - Parsed situation. Amounts are cents.
 * @param shock - `0.25` applies the drop. `0` leaves marks alone.
 * @returns The balance sheet in cents.
 * Side effects: none.
 */
function balanceSheetCents(situation: CustomSituation, shock: 0 | 0.25): number {
  const marked = situation.holdings.reduce((sum, holding) => {
    const drop =
      shock === 0.25 &&
      (holding.type === "stock" || holding.type === "etf" || holding.type === "crypto");
    return sum + (drop ? applyRatio(holding.valueCents, 0.75) : holding.valueCents);
  }, 0);
  const cash = situation.checkingCents + situation.savingsCents;
  const debt = situation.cards.reduce((sum, card) => sum + card.balanceCents, 0);
  return cash + marked - debt;
}

/**
 * Names the cash and income the plan actually uses.
 *
 * @param legs - Movement legs. A paycheck leg and a bonus leg are named separately.
 * @returns A phrase such as `cash, upcoming paychecks, and a bonus`.
 * Side effects: none.
 */
function sourcePhrase(legs: readonly Leg[]): string {
  const parts: string[] = [];
  if (legs.some((leg) => leg.kind === "cash") || !legs.some((leg) => leg.kind === "income")) {
    parts.push("cash");
  }
  if (legs.some((leg) => leg.kind === "income" && /paycheck/i.test(leg.label))) {
    parts.push("upcoming paychecks");
  }
  if (legs.some((leg) => leg.kind === "income" && /bonus/i.test(leg.label))) {
    parts.push("a bonus");
  }
  if (
    legs.some(
      (leg) => leg.kind === "income" && !/paycheck/i.test(leg.label) && !/bonus/i.test(leg.label),
    )
  ) {
    parts.push("upcoming income");
  }
  return joinPhrase(parts);
}

function joinPhrase(parts: readonly string[]): string {
  if (parts.length === 0) return "cash";
  if (parts.length === 1) return parts[0] ?? "cash";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

/**
 * @param lines - Obligation lines that make up the bill.
 * @returns The single bill's name, or `Bills` when the plan covers more than one.
 * Side effects: none.
 */
function billLabel(lines: readonly { label: string }[]): string {
  if (lines.length === 1) return lines[0]?.label ?? "Bills";
  return "Bills";
}

/**
 * Why a leg is dated when it is.
 *
 * @param kind - Engine action kind.
 * @param iso - Settlement date, `YYYY-MM-DD`.
 * @param asOf - Scenario clock.
 * @returns A short subtitle. Checking already on hand is not described as a transfer.
 * Side effects: none.
 */
function actionNote(kind: string, iso: string, asOf: string): string {
  if (kind === "checking_cash") return iso === asOf ? "already in checking" : "available that day";
  if (kind === "savings_transfer") return "transfer settles";
  if (kind.startsWith("sell_")) return "sale settles";
  if (kind === "existing_credit_line" || kind === "existing_heloc") return "draw settles";
  return "settles";
}

function incomeNote(label: string): string {
  if (/bonus/i.test(label)) return "bonus arrives";
  if (/paycheck/i.test(label)) return "paycheck arrives";
  return "income arrives";
}

function combinedNote(notes: readonly string[]): string {
  const unique = [...new Set(notes)];
  if (unique.length === 1) return unique[0] ?? "settles";
  if (unique.every((note) => note.startsWith("pays the bill"))) return "pays the bills";
  return unique.join(", ").slice(0, 80);
}

function displayName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || BANNED.test(trimmed)) return "This situation";
  return trimmed;
}
