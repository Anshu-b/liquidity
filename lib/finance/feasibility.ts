/**
 * @module
 * Feasibility gate. A candidate that fails here is not ranked as a usable plan.
 *
 * Reject negative available balances, reserve-floor breaches, missed due dates
 * after the settlement buffer, draws above available credit, unconfirmed income
 * treated as collected, retirement funds, hypothetical financing used to meet a
 * due date, and tax-lot sales larger than the lot. Agent A implements the checks.
 */
import type { Cents, FundingPlan, Policy } from "@/lib/contracts";
import type { ProjectionInput } from "@/lib/finance/project";
import { notImplemented } from "@/lib/stub";

/**
 * Why a candidate cannot be executed.
 * `uncoveredCents` is the smallest shortfall, in cents, when one can be named.
 * It is null when the candidate is feasible or when the shortfall is not a single number.
 */
export interface FeasibilityResult {
  feasible: boolean;
  reasons: string[];
  uncoveredCents: Cents | null;
}

/**
 * @param _plan - Candidate under test.
 * @param _snapshot - The same inputs the projector saw.
 * @param _policy - Reserve and permission policy.
 * @returns Feasibility, without mutating the plan.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function evaluateFeasibility(
  _plan: FundingPlan,
  _snapshot: ProjectionInput,
  _policy: Policy,
): FeasibilityResult {
  return notImplemented("lib/finance/feasibility.ts");
}
