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
import { compileSituation, type SourceLabel } from "@/lib/custom/compile";
import {
  customSituationSchema,
  customViewSchema,
  formatScenarioDate,
  SCENARIO_AS_OF,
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
    return idleView(name, compiled.netWorthCents, marketShock === 0.25);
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
  const flows = groupFlows(decision.plan, compiled.labels);
  return {
    requestId: decision.plan.id,
    personaName: name,
    asOfLabel: formatScenarioDate(SCENARIO_AS_OF),
    idle: false,
    feasible,
    conditional,
    headline: headline(name, feasible, usesSale, usesBorrowing, shortfallCents),
    recommendation: recommendation({
      feasible,
      conditional,
      purchaseCents: compiled.purchaseCents,
      shortfallCents,
      addedCents,
      usesSale,
      usesBorrowing,
      usesCash,
    }),
    purchaseCents: compiled.purchaseCents,
    netWorthCents: compiled.netWorthCents,
    shortfallCents,
    addedCosts,
    addedCents,
    totalCents,
    flows,
    timeline: timeline(decision.plan, compiled.labels),
    alternatives: alternatives(decision.candidates, decision.plan),
    stressActive: marketShock === 0.25,
    stressNote: null,
    usesSale,
    usesBorrowing,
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
    asOfLabel: formatScenarioDate(SCENARIO_AS_OF),
    idle: true,
    feasible: false,
    conditional: false,
    headline: "Add an expense to see a plan.",
    recommendation: "The engine runs when there is an amount due.",
    purchaseCents: 0,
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
  usesSale: boolean,
  usesBorrowing: boolean,
  shortfallCents: number | null,
): string {
  if (!feasible) {
    const gap = shortfallCents !== null ? ` The shortfall is ${wholeDollars(shortfallCents)}.` : "";
    return `${name} cannot cover this.${gap}`;
  }
  if (!usesSale && !usesBorrowing) return `${name} can pay this from cash.`;
  if (usesBorrowing && !usesSale) return `${name} can cover this by borrowing against assets.`;
  if (usesSale && !usesBorrowing) return `${name} can cover this by selling investments.`;
  return `${name} can cover this with cash, a sale, and borrowing.`;
}

function recommendation(input: {
  feasible: boolean;
  conditional: boolean;
  purchaseCents: number;
  shortfallCents: number | null;
  addedCents: number | null;
  usesSale: boolean;
  usesBorrowing: boolean;
  usesCash: boolean;
}): string {
  if (!input.feasible) {
    const gap =
      input.shortfallCents !== null
        ? ` The shortfall is ${wholeDollars(input.shortfallCents)}.`
        : "";
    return `This cannot be covered.${gap}`;
  }
  const extra =
    input.addedCents === null
      ? ""
      : ` The modeled extra cost is ${wholeDollars(input.addedCents)}.`;
  const depend = input.conditional ? " This depends on income that has not arrived." : "";
  if (!input.usesSale && !input.usesBorrowing) {
    return `Pay ${wholeDollars(input.purchaseCents)} from cash. Leave investments and borrowing alone.${extra}${depend}`;
  }
  const bits = [
    input.usesCash ? "cash" : null,
    input.usesSale ? "a sale of investments" : null,
    input.usesBorrowing ? "borrowing against assets" : null,
  ].filter((bit): bit is string => bit !== null);
  const via = bits.length > 0 ? bits.join(" and ") : "the available accounts";
  return `Use ${via} to cover ${wholeDollars(input.purchaseCents)}.${extra}${depend}`;
}

function groupFlows(plan: FundingPlan, labels: Record<string, SourceLabel>): CustomView["flows"] {
  const grouped = new Map<string, CustomView["flows"][number]>();
  for (const action of plan.actions) {
    if (action.amountCents <= 0) continue;
    const known = labels[action.sourceId];
    const kind = known?.kind ?? kindFromAction(action.kind);
    if (!kind) continue;
    const label = known?.label ?? fallbackLabel(action.kind);
    const current = grouped.get(label);
    if (current) {
      current.amountCents += action.amountCents;
      continue;
    }
    grouped.set(label, { id: action.sourceId, label, amountCents: action.amountCents, kind });
  }
  return [...grouped.values()].slice(0, 8);
}

function timeline(plan: FundingPlan, labels: Record<string, SourceLabel>): CustomView["timeline"] {
  return plan.actions
    .filter((action) => action.amountCents > 0)
    .map((action) => ({
      id: action.id,
      date: formatScenarioDate(action.expectedSettlementOn),
      label: labels[action.sourceId]?.label ?? fallbackLabel(action.kind),
      amountCents: action.amountCents,
    }))
    .slice(0, 24);
}

function alternatives(
  candidates: readonly FundingPlan[],
  winner: FundingPlan,
): CustomView["alternatives"] {
  const winnerSignature = signature(winner);
  const rows: CustomView["alternatives"] = [];
  const seen = new Set<string>();
  for (const plan of candidates) {
    if (rows.length >= 3) break;
    if (signature(plan) === winnerSignature) continue;
    const title = titleFor(plan);
    if (seen.has(title)) continue;
    seen.add(title);
    rows.push({ title, reason: reasonFor(plan, winner) });
  }
  return rows;
}

function signature(plan: FundingPlan): string {
  return plan.actions
    .map((action) => `${action.kind}:${action.sourceId}:${action.amountCents}`)
    .join("|");
}

function titleFor(plan: FundingPlan): string {
  const kinds = new Set(plan.actions.map((action) => action.kind));
  const sale = [...kinds].some((kind) => kind.startsWith("sell_"));
  const borrow = kinds.has("existing_credit_line") || kinds.has("existing_heloc");
  if (sale && borrow) return "Selling and borrowing";
  if (sale) return "Selling investments";
  if (borrow) return "Borrowing against assets";
  if (kinds.size === 0) return "No transfer";
  return "Cash only";
}

function reasonFor(plan: FundingPlan, winner: FundingPlan): string {
  if (plan.status === "infeasible" || plan.estimatedCostCents === null) {
    return "It leaves a gap, so it is not the recommendation.";
  }
  if (winner.estimatedCostCents !== null && plan.estimatedCostCents > winner.estimatedCostCents) {
    return `The modeled extra cost is ${wholeDollars(plan.estimatedCostCents - winner.estimatedCostCents)} higher.`;
  }
  const sale = plan.actions.some((action) => action.kind.startsWith("sell_"));
  const borrow = plan.actions.some(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  if (sale) return "It sells investments the recommendation keeps.";
  if (borrow) return "It borrows against assets the recommendation leaves alone.";
  return "It uses more steps for the same bills.";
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

function displayName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || BANNED.test(trimmed)) return "This situation";
  return trimmed;
}
