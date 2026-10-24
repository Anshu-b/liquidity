/**
 * @module
 * Named baselines from the plan: checking only, checking then savings, and
 * paying on the due date with no earlier buffer.
 *
 * The benchmark compares the optimizer to these. An infeasible baseline stays
 * infeasible. It does not borrow or sell to make the comparison look kinder.
 */
import type { BaselineId, FundingPlan } from "@/lib/contracts";
import { draftPlan } from "@/lib/finance/planDraft";
import { buildCandidate, type StrategySpec } from "@/lib/finance/schedule";
import { snapshotFingerprint } from "@/lib/finance/fingerprint";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import type { ProjectionInput } from "@/lib/finance/types";

/**
 * Materializes one naive strategy.
 *
 * @param baseline - Which naive strategy to materialize.
 * @param snapshot - Snapshot the optimizer also sees.
 * @param obligationIds - Obligations the baseline must try to cover.
 * @returns A plan. Policy violations, including the ignored buffer, stay infeasible.
 * Side effects: none.
 */
export function buildBaseline(
  baseline: BaselineId,
  snapshot: ProjectionInput,
  obligationIds: readonly string[],
): FundingPlan {
  const normalized = normalizeSnapshot(snapshot, obligationIds);
  const spec = baselineSpec(baseline);
  const candidate = buildCandidate(normalized, spec);
  const drafted = draftPlan(normalized, candidate, snapshotFingerprint(normalized));
  const facts = [
    `Baseline ${baseline}.`,
    ...drafted.feasibility.reasons,
    ...candidate.notes,
  ].filter((fact) => fact.length > 0);
  drafted.plan.explanationFacts = facts.length > 0 ? facts : [`Baseline ${baseline}.`];
  return drafted.plan;
}

/**
 * @param baseline - Baseline id from the contract.
 * @returns The spec that implements it.
 * Side effects: none.
 */
function baselineSpec(baseline: BaselineId): StrategySpec {
  const shared: StrategySpec = {
    id: `baseline-${baseline}`,
    family: "checking_then_savings",
    paymentTiming: "buffer",
    preserveCheckingSurplus: false,
    relyOnUnverifiedInflows: true,
    useSavings: true,
    saleMode: "none",
    saleFraction: 1,
    useLine: false,
    accelerateRevolving: false,
  };
  if (baseline === "checking_only") {
    return { ...shared, useSavings: false };
  }
  if (baseline === "fixed_due_date") {
    return { ...shared, paymentTiming: "due" };
  }
  return shared;
}
