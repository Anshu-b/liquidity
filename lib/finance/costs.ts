/**
 * @module
 * Incremental cash-cost model.
 *
 * Include illustrative loan interest, fixed fees, forgone after-tax savings
 * yield, and estimated immediate capital-gains tax. Do not add speculative
 * investment returns to the same number. Risk flags are separate from the cost.
 * Agent A implements this file.
 */
import type { Cents, FundingAction } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** Named components of `FundingPlan.costBreakdown`. Values are cents. */
export interface CostBreakdown {
  totalCents: Cents | null;
  components: Record<string, Cents>;
  riskFlags: string[];
}

/**
 * @param _actions - Actions in one candidate.
 * @param _horizonDays - Comparison window. Jordan's loan comparison uses a 6-month horizon on top of the 60-day funding need.
 * @returns The modeled cash cost. Null total means the candidate is not priced because it is infeasible.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function estimateCashCost(
  _actions: readonly FundingAction[],
  _horizonDays: number,
): CostBreakdown {
  return notImplemented("lib/finance/costs.ts");
}
