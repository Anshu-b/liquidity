/**
 * @module
 * Deterministic candidate generator.
 *
 * Enumerate at most 25 candidates: checking then savings, a protected-cash
 * variant, savings then checking, specific-lot sales ordered by estimated tax,
 * an approved existing line, and a few hybrids. Rank with `FUNDING_RANKING_POLICY`.
 * Do not claim global optimality. The function does not read the clock.
 */
import { FUNDING_RANKING_POLICY, type FundingDecision, type FundingPlan } from "@/lib/contracts";
import { explanationFacts } from "@/lib/finance/explain";
import { derivePlanStatus } from "@/lib/finance/planStatus";
import { snapshotFingerprint } from "@/lib/finance/fingerprint";
import { draftPlan, type DraftedPlan } from "@/lib/finance/planDraft";
import { projectDailyBalances } from "@/lib/finance/project";
import { assessSafeToSpend } from "@/lib/finance/safeSpend";
import { buildCandidate, strategySpecs } from "@/lib/finance/schedule";
import { assertProjectable, checkingUncertainty, normalizeSnapshot } from "@/lib/finance/snapshot";
import { enumerateFundingSources } from "@/lib/finance/strategies";
import type { OptimizeInput } from "@/lib/finance/types";
import { CONTRACT_SCHEMA_VERSION } from "@/lib/contracts";

export type { OptimizeInput } from "@/lib/finance/types";

/**
 * Chooses a funding plan for the selected obligations.
 *
 * @param input - Snapshot, obligation ids, and optional purchase or floor overrides.
 * @returns The selected plan, every enumerated candidate, the forecast, and exclusions.
 * @throws FinanceError when the ledger itself cannot be projected (duplicate ids, unbalanced transfers).
 * Side effects: none. In particular this function does not write a work item.
 */
export function optimizeFunding(input: OptimizeInput): FundingDecision {
  assertProjectable(input);
  const snapshot = normalizeSnapshot(input);
  const excluded = enumerateFundingSources(snapshot).excluded;
  const rankingPolicy = [...FUNDING_RANKING_POLICY];
  const safeToSpend = assessSafeToSpend(input);
  const hash = snapshotFingerprint(snapshot);
  const uncertainty = checkingUncertainty(snapshot);

  if (uncertainty.length > 0) {
    const plan = uncertainPlan(snapshot, hash, uncertainty);
    const decision: FundingDecision = {
      plan,
      candidates: [plan],
      forecast: [],
      excludedInstruments: excluded,
      rankingPolicy,
    };
    const uncertainStatus = derivePlanStatus({
      context: "proposal",
      planStatus: plan.status,
      protectedFeasible: false,
      reasons: uncertainty,
    });
    plan.explanationFacts = [
      uncertainStatus.headline,
      ...explanationFacts(decision, {
        family: "checking_then_savings",
        notes: uncertainty.map((code) => `Uncertainty: ${code}.`),
        safeToSpend,
      }),
    ];
    return decision;
  }

  const seen = new Set<string>();
  const drafted: DraftedPlan[] = [];
  for (const spec of strategySpecs(snapshot)) {
    const candidate = buildCandidate(snapshot, spec);
    const signature = candidate.actions
      .map(
        (action) =>
          `${action.kind}:${action.sourceId}:${action.amountCents}:${action.expectedSettlementOn}`,
      )
      .join("|");
    if (seen.has(signature)) {
      continue;
    }
    seen.add(signature);
    drafted.push(draftPlan(snapshot, candidate, hash));
    if (drafted.length >= 25) {
      break;
    }
  }

  const ranked = [...drafted].sort(compareDrafts);
  const winner =
    ranked[0] ??
    draftPlan(
      snapshot,
      buildCandidate(snapshot, strategySpecs(snapshot)[0] ?? fallbackSpec()),
      hash,
    );
  const explainedLane = winner.feasibility.protectedFeasible ? "protected" : "conditional";
  const forecast = projectDailyBalances({
    ...snapshot,
    plannedActions: winner.plan.actions,
    explainedLane,
    paymentDateOverrides: winner.candidate.paymentDateOverrides,
  });
  const decision: FundingDecision = {
    plan: winner.plan,
    candidates: ranked.map((row) => row.plan),
    forecast,
    excludedInstruments: excluded,
    rankingPolicy,
  };
  const lowestChecking = forecast.reduce<number | null>(
    (lowest, day) =>
      lowest === null || day.checkingClosingCents < lowest ? day.checkingClosingCents : lowest,
    null,
  );
  for (const row of ranked) {
    const derived = derivePlanStatus({
      context: "proposal",
      planStatus: row.plan.status,
      protectedFeasible: row.feasibility.protectedFeasible,
      reasons: row.feasibility.reasons,
      lowestCheckingCents: row === winner ? lowestChecking : null,
      checkingFloorCents: snapshot.policy.checkingFloorCents,
    });
    row.plan.explanationFacts = [
      derived.headline,
      ...explanationFacts(
        { ...decision, plan: row.plan },
        {
          family: row.candidate.spec.family,
          notes: row.candidate.notes,
          feasibilityReasons: row.feasibility.reasons,
          uncoveredCents: row.feasibility.uncoveredCents,
          safeToSpend: row === winner ? safeToSpend : undefined,
        },
      ),
    ];
  }
  return decision;
}

/**
 * Feasible full-coverage plans first, then lowest modeled cost, then lower risk,
 * then fewer actions, then the plan id.
 *
 * @param left - One drafted candidate.
 * @param right - Another drafted candidate.
 * @returns A sort comparator result.
 * Side effects: none.
 */
function compareDrafts(left: DraftedPlan, right: DraftedPlan): number {
  const coverage = Number(right.feasibility.feasible) - Number(left.feasibility.feasible);
  if (coverage !== 0) {
    return coverage;
  }
  if (!left.feasibility.feasible && !right.feasibility.feasible) {
    const leftHole = left.feasibility.uncoveredCents;
    const rightHole = right.feasibility.uncoveredCents;
    if (leftHole !== null && rightHole !== null && leftHole !== rightHole) {
      return leftHole - rightHole;
    }
  }
  const preference =
    Number(left.plan.riskFlags.includes("asset_policy_avoided")) -
    Number(right.plan.riskFlags.includes("asset_policy_avoided"));
  if (preference !== 0) {
    return preference;
  }
  const leftCost = left.plan.estimatedCostCents;
  const rightCost = right.plan.estimatedCostCents;
  if (leftCost === null && rightCost !== null) {
    return 1;
  }
  if (leftCost !== null && rightCost === null) {
    return -1;
  }
  if (leftCost !== null && rightCost !== null && leftCost !== rightCost) {
    return leftCost - rightCost;
  }
  const risk = riskCategory(left.plan.riskFlags) - riskCategory(right.plan.riskFlags);
  if (risk !== 0) {
    return risk;
  }
  const actions = left.plan.actions.length - right.plan.actions.length;
  if (actions !== 0) {
    return actions;
  }
  return left.plan.id.localeCompare(right.plan.id);
}

/**
 * @param flags - Risk tokens on a plan.
 * @returns `0` operational, `1` market or timing, `2` missing data. Lower sorts first.
 * Side effects: none.
 */
function riskCategory(flags: readonly string[]): number {
  const severe = ["stale_marks", "insufficient_verified_data", "home_foreclosure_exposure"];
  const elevated = [
    "uncertain_deposits",
    "variable_rate",
    "collateral_call_risk",
    "crypto_volatility",
    "concentrated_sale",
    "market_drop_stress",
    "no_repayment_source",
  ];
  if (flags.some((flag) => severe.includes(flag))) {
    return 2;
  }
  if (flags.some((flag) => elevated.includes(flag))) {
    return 1;
  }
  return 0;
}

/**
 * @returns A cash spec used only when a snapshot produced no strategies.
 * Side effects: none.
 */
function fallbackSpec() {
  return {
    id: "checking-then-savings",
    family: "checking_then_savings" as const,
    paymentTiming: "buffer" as const,
    preserveCheckingSurplus: false,
    relyOnUnverifiedInflows: true,
    useSavings: true,
    saleMode: "none" as const,
    saleFraction: 1,
    useLine: false,
    accelerateRevolving: false,
  };
}

/**
 * A plan that refuses to invent a number when checking cannot be verified.
 *
 * @param snapshot - Normalized snapshot.
 * @param hash - Forecast fingerprint.
 * @param reasons - Uncertainty codes.
 * @returns An infeasible plan with no actions and a null cost.
 * Side effects: none.
 */
function uncertainPlan(
  snapshot: ReturnType<typeof normalizeSnapshot>,
  hash: string,
  reasons: readonly string[],
): FundingPlan {
  return {
    id: `${snapshot.personaId}-uncertain-${hash.slice(0, 8)}`.slice(0, 81),
    personaId: snapshot.personaId,
    version: 1,
    asOfDate: snapshot.asOfDate,
    obligationIds: [...snapshot.obligationIds].sort(),
    actions: [],
    status: "infeasible",
    estimatedCostCents: null,
    costBreakdown: {},
    riskFlags: ["insufficient_verified_data", ...reasons],
    explanationFacts: ["Pending explanation."],
    assumptionIds: [],
    forecastHash: hash,
    createdAt: snapshot.createdAt,
    contractSchemaVersion: CONTRACT_SCHEMA_VERSION,
  };
}
