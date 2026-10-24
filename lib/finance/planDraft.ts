/**
 * @module
 * Turns a built candidate into a contract `FundingPlan`.
 *
 * Status follows the lanes. A conditional-only success stays `conditional`.
 * A protected success that still needs a person stays `needs_approval`.
 * Nothing in this module marks a plan `executed`.
 */
import type { FundingPlan, PlanStatus } from "@/lib/contracts";
import { CONTRACT_SCHEMA_VERSION } from "@/lib/contracts";
import { estimateCashCost } from "@/lib/finance/costs";
import { DEFAULT_COST_ASSUMPTIONS } from "@/lib/finance/assumptions";
import { evaluateFeasibility, type FeasibilityResult } from "@/lib/finance/feasibility";
import type { BuiltCandidate } from "@/lib/finance/schedule";
import type { EngineSnapshot } from "@/lib/finance/types";

/** A plan plus the feasibility result that chose its status. */
export interface DraftedPlan {
  plan: FundingPlan;
  feasibility: FeasibilityResult;
  candidate: BuiltCandidate;
}

/**
 * Prices one candidate and assigns its status.
 * `explanationFacts` is left empty. The optimizer fills it once the forecast exists.
 *
 * @param snapshot - Normalized snapshot.
 * @param candidate - Dated actions from `buildCandidate`.
 * @param forecastHash - Fingerprint of the snapshot. The same hash is stored on every candidate from one run.
 * @returns The contract plan and the feasibility result.
 * Side effects: none.
 */
export function draftPlan(
  snapshot: EngineSnapshot,
  candidate: BuiltCandidate,
  forecastHash: string,
): DraftedPlan {
  const placeholder = shell(snapshot, candidate, forecastHash, "infeasible");
  const feasibility = evaluateFeasibility(placeholder, snapshot, snapshot.policy);
  const days =
    Math.max(0, snapshot.repaymentMonths) * DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth;
  const cost = estimateCashCost(candidate.actions, days, {
    yields: candidate.yields,
    interest: candidate.interest,
    gains: candidate.gains,
    cardInterestCents: candidate.cardInterestCents,
    infeasible: !feasibility.feasible,
  });
  const riskFlags = [...candidate.riskFlags, ...cost.riskFlags];
  if (feasibility.feasible && !feasibility.protectedFeasible) {
    riskFlags.push("uncertain_deposits");
  }
  const plan = shell(snapshot, candidate, forecastHash, statusFor(snapshot, feasibility));
  plan.estimatedCostCents = cost.totalCents;
  plan.costBreakdown = cost.components;
  plan.riskFlags = [...new Set(riskFlags)];
  return { plan, feasibility, candidate };
}

/**
 * @param snapshot - Normalized snapshot.
 * @param feasibility - Result of replaying the candidate.
 * @returns The plan status. Never `executed`.
 * Side effects: none.
 */
function statusFor(snapshot: EngineSnapshot, feasibility: FeasibilityResult): PlanStatus {
  if (!feasibility.feasible) {
    return "infeasible";
  }
  if (!feasibility.protectedFeasible) {
    return "conditional";
  }
  if (snapshot.policy.requireApprovalForEveryTransfer) {
    return "needs_approval";
  }
  return "ready";
}

/**
 * @param snapshot - Normalized snapshot.
 * @param candidate - Built actions.
 * @param forecastHash - Snapshot fingerprint.
 * @param status - Status to store.
 * @returns A plan shell. Cost fields are filled by the caller.
 * Side effects: none.
 */
function shell(
  snapshot: EngineSnapshot,
  candidate: BuiltCandidate,
  forecastHash: string,
  status: PlanStatus,
): FundingPlan {
  const id = `${snapshot.personaId}-${candidate.spec.id}-${forecastHash.slice(0, 8)}`.slice(0, 81);
  return {
    id,
    personaId: snapshot.personaId,
    version: 1,
    asOfDate: snapshot.asOfDate,
    obligationIds: [...snapshot.obligationIds].sort(),
    actions: candidate.actions,
    status,
    estimatedCostCents: null,
    costBreakdown: {},
    riskFlags: [],
    explanationFacts: ["Pending explanation."],
    assumptionIds: candidate.assumptionIds,
    forecastHash,
    createdAt: snapshot.createdAt,
    contractSchemaVersion: CONTRACT_SCHEMA_VERSION,
  };
}
