/**
 * @module
 * Plans a custom situation with `optimizeFunding`.
 *
 * The same inputs always produce the same view. There is no branch on a
 * particular dollar amount. An infeasible plan reports the engine shortfall
 * and is not described as funded, safe, or approved.
 */
import type { FinancialAccount, FundingAction, FundingPlan } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { evaluateFeasibility, optimizeFunding } from "@/lib/finance";
import { DEFAULT_COST_ASSUMPTIONS } from "@/lib/finance/assumptions";
import { quoteExistingDraw } from "@/lib/finance/borrow";
import type { YieldLeg } from "@/lib/finance/costs";
import { addCalendarDays } from "@/lib/finance/dates";
import { FinanceError } from "@/lib/finance/errors";
import { applyRatio, forgoneYieldCents, simpleInterestCents } from "@/lib/finance/money";
import { buildCandidate, strategySpecs } from "@/lib/finance/schedule";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import { paymentDate } from "@/lib/finance/simulate";
import { compileSituation, type CompiledSituation, type SourceLabel } from "@/lib/custom/compile";
import {
  centsAsDollars,
  costDollars,
  customSituationSchema,
  customViewSchema,
  formatScenarioDate,
  scenarioAsOf,
  shownDollars,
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
      wrapper.marketShock === 0.25
        ? withStress(wrapper.situation, calm, plan(wrapper.situation, 0.25))
        : calm;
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
    ? withYieldNotes(
        Object.entries(decision.plan.costBreakdown)
          .filter(([, value]) => value > 0)
          .map(([key, value]) => ({
            label: COST_LABELS[key] ?? "Other modeled cost",
            cents: value,
          })),
        decision.plan,
        compiled,
      )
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
    calculation: loanCalculation(decision.plan, compiled, situation),
    shock: null,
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

function withStress(
  situation: CustomSituation,
  calm: CustomView,
  stressed: CustomView,
): CustomView {
  const shock = shockReport(situation, calm, stressed);
  return {
    ...stressed,
    stressActive: true,
    stressNote: shock.note,
    shock,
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
    calculation: null,
    shock: null,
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
    input.addedCents === null ? "" : ` The modeled extra cost is ${costDollars(input.addedCents)}.`;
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

/**
 * Loan math for the winner, using the same simple-interest function as the engine.
 * The day count is `repaymentMonths × daysPerRepaymentMonth`. The engine does not
 * build a payment schedule, so the repayment sentence says that.
 *
 * @param plan - The optimizer's winner. Interest cents come from `costBreakdown.loan_interest`.
 * @param compiled - Accounts that carry each line's APR.
 * @param situation - Supplies the repayment length. Months are the form value, not a guessed term.
 * @returns The term, each draw's formula, and the repayment limit. Null when this plan does not borrow,
 *   or when the formulas do not add up to the engine's interest.
 * Side effects: none.
 */
function loanCalculation(
  plan: FundingPlan,
  compiled: CompiledSituation,
  situation: CustomSituation,
): CustomView["calculation"] {
  const draws = plan.actions.filter(
    (action) =>
      (action.kind === "existing_credit_line" || action.kind === "existing_heloc") &&
      action.amountCents > 0,
  );
  if (draws.length === 0) return null;
  const months = situation.advanced.repaymentMonths;
  const daysPerMonth = DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth;
  const days = Math.max(0, months) * daysPerMonth;
  if (days <= 0) return null;
  const rows: NonNullable<CustomView["calculation"]>["draws"] = [];
  for (const action of draws) {
    const account = compiled.input.accounts.find((row) => row.id === action.sourceId);
    if (!account || account.apr === undefined) return null;
    const interestCents = simpleInterestCents(cents(action.amountCents), account.apr, days);
    const label = compiled.labels[action.sourceId]?.label ?? "Borrow";
    rows.push({
      label,
      principalCents: action.amountCents,
      apr: account.apr,
      days,
      interestCents,
      formula: interestFormula(action.amountCents, account.apr, days, interestCents),
    });
  }
  const interestCents = rows.reduce((sum, row) => sum + row.interestCents, 0);
  const engineInterest = plan.costBreakdown.loan_interest ?? 0;
  if (interestCents !== engineInterest) return null;
  const monthWord = months === 1 ? "month" : "months";
  return {
    months,
    days,
    method: "simple",
    term: `Interest covers ${months} ${monthWord}. The engine counts ${daysPerMonth} days in each of those months, so this interest covers ${days} days.`,
    methodNote:
      "The engine uses simple interest: principal × APR × days/365, rounded to the nearest cent.",
    draws: rows,
    interestCents,
    repayment: `The engine does not schedule repayment. It charges simple interest on the full borrowed amount for all ${days} days, and it does not pay the loan down from a paycheck or any other source.`,
    windowNote: interestWindow(days, draws, compiled.dueLines),
  };
}

/**
 * Says that the interest day count is not anchored to the draw settlement or the bill due date.
 * The engine prices `repaymentMonths × 30` on the full principal and stores no start date.
 *
 * @param days - Accrual days already checked against `simpleInterestCents`.
 * @param draws - Borrow actions on the winner. Their settlement dates are quoted.
 * @param dueLines - Bill lines. A single line names that due date.
 * @returns The sentence the calculation section shows. At most 400 characters.
 * Side effects: none.
 */
function interestWindow(
  days: number,
  draws: readonly FundingAction[],
  dueLines: readonly { dueOn: string }[],
): string {
  const settlements = [...new Set(draws.map((draw) => draw.expectedSettlementOn))].sort();
  const settleDates = settlements.map((iso) => formatScenarioDate(iso));
  const settle =
    settleDates.length === 1
      ? `${settleDates[0]}, when the draw settles`
      : `${settleDates.join(" and ")}, when the draws settle`;
  const dated = `These ${days} days do not start on ${settle}${dueClause(dueLines)}. The engine has no calendar start for this interest. It prices all ${days} days on the full principal.`;
  if (dated.length <= 400) return dated;
  const undated = `These ${days} days do not start on ${settle}. The engine has no calendar start for this interest. It prices all ${days} days on the full principal.`;
  return undated.length <= 400 ? undated : `${undated.slice(0, 397)}...`;
}

/**
 * @param dueLines - Bill lines already formatted as `Due …`.
 * @returns A clause naming that due date, or empty when no bill date is known.
 * Side effects: none.
 */
function dueClause(dueLines: readonly { dueOn: string }[]): string {
  if (dueLines.length !== 1) {
    return dueLines.length > 1 ? ", and they do not start on the bill due dates shown above" : "";
  }
  const date = dueLines[0]?.dueOn.replace(/^Due /, "") ?? "";
  if (!date) return "";
  if (date.includes(" through ") || date.includes(" and ")) {
    return `, and they do not start on ${date}`;
  }
  return `, and they do not start on ${date}, when the bill is due`;
}

/**
 * Attaches the compound forgone-yield formula when it reproduces the engine's cents.
 * Day count and dates come from the winning spec's yield legs, not from a second calendar.
 *
 * @param costs - Positive cost rows. Cents are integers.
 * @param plan - The optimizer's winner.
 * @param compiled - The same input the optimizer just planned.
 * @returns The same rows. The forgone-yield row gains a note when the rebuilt legs match.
 * Side effects: none.
 */
function withYieldNotes(
  costs: { label: string; cents: number }[],
  plan: FundingPlan,
  compiled: CompiledSituation,
): { label: string; cents: number; note?: string }[] {
  const yieldCents = plan.costBreakdown.forgone_savings_yield ?? 0;
  if (yieldCents <= 0) return costs;
  const note = yieldNoteFor(plan, compiled, yieldCents);
  if (!note) return costs;
  return costs.map((cost) => (cost.label === "Forgone yield" ? { ...cost, note } : cost));
}

/**
 * Rebuilds the winner's yield legs and writes the formula only when the cents match.
 *
 * @param plan - Winner. Its id embeds the spec id.
 * @param compiled - Optimizer input for that plan.
 * @param yieldCents - `costBreakdown.forgone_savings_yield`, in cents.
 * @returns The note, or null when the rebuilt legs do not match the plan.
 * Side effects: none.
 */
function yieldNoteFor(
  plan: FundingPlan,
  compiled: CompiledSituation,
  yieldCents: number,
): string | null {
  const snapshot = normalizeSnapshot(compiled.input);
  const prefix = `${snapshot.personaId}-`;
  const spec = strategySpecs(snapshot)
    .filter((candidate) => plan.id.startsWith(`${prefix}${candidate.id}-`))
    .sort((left, right) => right.id.length - left.id.length)[0];
  if (!spec) return null;
  const built = buildCandidate(snapshot, spec);
  const planSavings = plan.actions.filter((action) => action.kind === "savings_transfer");
  const builtSavings = built.actions.filter((action) => action.kind === "savings_transfer");
  const sameSavings =
    planSavings.length === builtSavings.length &&
    planSavings.every((action) =>
      builtSavings.some(
        (other) =>
          other.id === action.id &&
          other.amountCents === action.amountCents &&
          other.effectiveOn === action.effectiveOn &&
          other.expectedSettlementOn === action.expectedSettlementOn,
      ),
    );
  if (!sameSavings || built.yields.length === 0) return null;
  const reproduced = built.yields.reduce(
    (sum, leg) => sum + forgoneYieldCents(cents(leg.principalCents), leg.apy, leg.days),
    0,
  );
  if (reproduced !== yieldCents) return null;
  const sentences = built.yields.map((leg) => yieldSentence(leg, planSavings));
  if (sentences.some((sentence) => sentence === null)) return null;
  const note = sentences.join(" ");
  return note.length > 0 && note.length <= 500 ? note : null;
}

/**
 * @param leg - One savings transfer's yield. `days` is the engine's count.
 * @param actions - Savings transfers on the winner, used for start and settlement dates.
 * @returns The formula and the transfer window, or null when the leg has no matching transfer.
 * Side effects: none.
 */
function yieldSentence(leg: YieldLeg, actions: readonly FundingAction[]): string | null {
  const action = actions.find((row) => row.id === leg.actionId);
  if (!action) return null;
  const yieldCents = forgoneYieldCents(cents(leg.principalCents), leg.apy, leg.days);
  const neededOn = formatScenarioDate(addCalendarDays(action.expectedSettlementOn, leg.days));
  const span =
    leg.days === 1 ? "That 1 day of lost yield runs" : `Those ${leg.days} days of lost yield run`;
  return `${shownDollars(leg.principalCents)} × ((1 + ${formatApr(leg.apy)}) ^ (${leg.days}/365) - 1) = ${centsAsDollars(yieldCents)}. The transfer starts ${formatScenarioDate(action.effectiveOn)} and settles ${formatScenarioDate(action.expectedSettlementOn)}. ${span} from settlement until ${neededOn}, when checking needs the cash.`;
}

/**
 * @param principalCents - Draw principal, in cents.
 * @param apr - Decimal annual rate.
 * @param days - Accrual days.
 * @param interestCents - `simpleInterestCents` for those inputs.
 * @returns The formula with those figures, such as `$37,500 × 7.9% × 180/365 = $1,460.96`.
 * Side effects: none.
 */
function interestFormula(
  principalCents: number,
  apr: number,
  days: number,
  interestCents: number,
): string {
  return `${shownDollars(principalCents)} × ${formatApr(apr)} × ${days}/365 = ${centsAsDollars(interestCents)}`;
}

/**
 * @param apr - Decimal annual rate. `0.079` is 7.9%.
 * @returns A percent with trailing zeros removed, such as `7.9%` or `19.99%`.
 * Side effects: none.
 */
function formatApr(apr: number): string {
  const hundredths = Math.round(apr * 10_000);
  const whole = Math.trunc(hundredths / 100);
  const fraction = Math.abs(hundredths % 100);
  if (fraction === 0) return `${whole}%`;
  if (fraction % 10 === 0) return `${whole}.${fraction / 10}%`;
  return `${whole}.${fraction.toString().padStart(2, "0")}%`;
}

/**
 * Compares the unmarked plan with the 25% plan.
 * Investment marks use the engine's `applyRatio` haircut on stock, ETF, and crypto.
 * Borrowing room uses `quoteExistingDraw` at a 0 drop and, for market collateral, at 25%.
 * Property is not repriced. The standing collateral check inside the optimizer already
 * uses a 25% drop, so this button does not apply a second one.
 *
 * @param situation - The inputs both plans share.
 * @param calm - The plan with `marketShock` 0.
 * @param stressed - The plan with `marketShock` 0.25.
 * @returns Before and after cents, whether the plan's dollars moved, and the sentences the screen shows.
 * Side effects: none.
 */
function shockReport(
  situation: CustomSituation,
  calm: CustomView,
  stressed: CustomView,
): NonNullable<CustomView["shock"]> {
  const investmentsBeforeCents = marketInvestmentCents(situation, 0);
  const investmentsAfterCents = marketInvestmentCents(situation, 0.25);
  const room = borrowingRoom(situation);
  const changed = planDollarsChanged(calm, stressed);
  const investmentLine = investmentSentence(investmentsBeforeCents, investmentsAfterCents);
  const roomLine = roomSentence(room);
  const note = shockNote(calm, stressed, changed, investmentLine, roomLine, room);
  return {
    investmentsBeforeCents,
    investmentsAfterCents,
    borrowingBeforeCents: room.before,
    borrowingAfterCents: room.after,
    planChanged: changed,
    investmentLine,
    note,
  };
}

function planDollarsChanged(calm: CustomView, stressed: CustomView): boolean {
  if (calm.recommendation !== stressed.recommendation) return true;
  if (calm.headline !== stressed.headline) return true;
  if (calm.shortfallCents !== stressed.shortfallCents) return true;
  if (calm.usesSale !== stressed.usesSale) return true;
  if (calm.usesBorrowing !== stressed.usesBorrowing) return true;
  if (calm.totalCents !== stressed.totalCents) return true;
  if (calm.addedCents !== stressed.addedCents) return true;
  const signature = (view: CustomView) =>
    view.flows.map((flow) => `${flow.kind}:${flow.amountCents}`).join("|");
  return signature(calm) !== signature(stressed);
}

function investmentSentence(before: number, after: number): string {
  if (before === 0 && after === 0) {
    return "There are no stock, fund, or crypto holdings to reprice.";
  }
  if (before === after) return `Investments stay at ${shownDollars(before)}.`;
  return `Investments fell from ${shownDollars(before)} to ${shownDollars(after)}.`;
}

interface BorrowingRoom {
  before: number | null;
  after: number | null;
  securitiesBefore: number | null;
  securitiesAfter: number | null;
  propertyCents: number | null;
}

function roomSentence(room: BorrowingRoom): string {
  const parts: string[] = [];
  if (room.securitiesBefore !== null && room.securitiesAfter !== null) {
    parts.push(
      room.securitiesBefore === room.securitiesAfter
        ? `Borrowing room against investments stays ${shownDollars(room.securitiesBefore)}.`
        : `Borrowing room against investments fell from ${shownDollars(room.securitiesBefore)} to ${shownDollars(room.securitiesAfter)}.`,
    );
  }
  if (room.propertyCents !== null) {
    parts.push(
      `Borrowing room against property stays ${shownDollars(room.propertyCents)}. This drop does not reprice property.`,
    );
  }
  return parts.join(" ");
}

function shockNote(
  calm: CustomView,
  stressed: CustomView,
  changed: boolean,
  investmentLine: string,
  roomLine: string,
  room: BorrowingRoom,
): string {
  const roomTail = roomLine.length > 0 ? ` ${roomLine}` : "";
  if (!changed && !calm.usesSale && !calm.usesBorrowing) {
    const unused = room.before === null ? "" : " This plan does not draw the borrowing room.";
    return `Your plan doesn't use investments, so a 25% drop doesn't change it. ${investmentLine}${roomTail}${unused}`;
  }
  if (!changed && calm.usesBorrowing) {
    const borrowed = calm.flows
      .filter((flow) => flow.kind === "borrow")
      .reduce((sum, flow) => sum + flow.amountCents, 0);
    const interest = stressed.calculation?.interestCents;
    const interestLine =
      interest === undefined
        ? " The modeled interest is unchanged."
        : ` The interest stays ${centsAsDollars(interest)}.`;
    return `This plan still borrows ${shownDollars(borrowed)}.${interestLine} ${investmentLine}${roomTail} The draw still fits, so the plan does not change.`;
  }
  if (!changed) {
    return `The 25% drop does not change this plan. ${investmentLine}${roomTail}`;
  }
  return `The 25% drop changed this plan. ${investmentLine}${roomTail}`;
}

/**
 * Stock, ETF, and crypto marks. Property and other assets are left out.
 * A 25% shock uses `applyRatio(..., 0.75)`, the same rounding as a stressed sale price.
 *
 * @param situation - Parsed situation. Holding values are cents.
 * @param shock - `0.25` haircuts market holdings. `0` leaves them alone.
 * @returns The sum in cents.
 * Side effects: none.
 */
function marketInvestmentCents(situation: CustomSituation, shock: 0 | 0.25): number {
  return situation.holdings.reduce((sum, holding) => {
    if (holding.type !== "stock" && holding.type !== "etf" && holding.type !== "crypto") {
      return sum;
    }
    return sum + (shock === 0.25 ? applyRatio(holding.valueCents, 0.75) : holding.valueCents);
  }, 0);
}

/**
 * Collateral room at today's marks and after a 25% market drop.
 * A property line is quoted without the market haircut. A securities line is quoted both ways
 * through `quoteExistingDraw`, so the cents are the engine's capacity, not a second formula.
 *
 * @param situation - Parsed situation.
 * @returns Null rooms when the situation has no modeled line. Amounts are cents.
 * Side effects: none.
 */
function borrowingRoom(situation: CustomSituation): BorrowingRoom {
  const compiled = compileSituation(situation, 0);
  let securitiesBefore = 0;
  let securitiesAfter = 0;
  let property = 0;
  let sawSecurities = false;
  let sawProperty = false;
  for (const line of compiled.input.accounts) {
    const apr = line.apr;
    if (line.kind !== "line_of_credit" || apr === undefined || !line.creditTerms?.maxLtv) {
      continue;
    }
    const positions = collateralFor(compiled, line);
    if (positions.length === 0) continue;
    const propertyLine = positions.every((position) => position.property);
    const marketLine = positions.some((position) => !position.property && !position.ineligible);
    if (!propertyLine && !marketLine) continue;
    const quoted = (drop: number) =>
      quoteExistingDraw(
        line,
        cents(0),
        apr,
        0,
        drop,
        positions.map((position) => ({
          accountId: position.accountId,
          marketValueCents: position.marketValueCents,
          ineligible: position.ineligible,
        })),
      ).stressedCapacityCents ?? 0;
    if (propertyLine) {
      sawProperty = true;
      property += quoted(0);
      continue;
    }
    sawSecurities = true;
    securitiesBefore += quoted(0);
    securitiesAfter += quoted(0.25);
  }
  const before = (sawSecurities ? securitiesBefore : 0) + (sawProperty ? property : 0);
  const after = (sawSecurities ? securitiesAfter : 0) + (sawProperty ? property : 0);
  return {
    before: sawSecurities || sawProperty ? before : null,
    after: sawSecurities || sawProperty ? after : null,
    securitiesBefore: sawSecurities ? securitiesBefore : null,
    securitiesAfter: sawSecurities ? securitiesAfter : null,
    propertyCents: sawProperty ? property : null,
  };
}

function collateralFor(
  compiled: CompiledSituation,
  line: FinancialAccount,
): { accountId: string; marketValueCents: number; ineligible: boolean; property: boolean }[] {
  const ids = line.creditTerms?.collateralAccountIds ?? [];
  return ids.map((accountId) => {
    const account = compiled.input.accounts.find((row) => row.id === accountId);
    const market = (compiled.input.holdings ?? [])
      .filter((holding) => holding.accountId === accountId)
      .reduce((sum, holding) => sum + holding.estimatedMarketValueCents, 0);
    return {
      accountId,
      marketValueCents: market || account?.marketValueCents || 0,
      ineligible: account?.kind === "crypto",
      property: account?.kind === "property",
    };
  });
}
