/**
 * @module
 * Named baselines from the plan: checking only, checking then savings, and
 * paying on the due date with no earlier buffer. The benchmark compares the
 * optimizer to these. Agent A implements this file.
 */
import type { BaselineId, FundingPlan } from "@/lib/contracts";
import type { ProjectionInput } from "@/lib/finance/project";
import { notImplemented } from "@/lib/stub";

/**
 * @param _baseline - Which naive strategy to materialize.
 * @param _snapshot - Snapshot the optimizer also sees.
 * @param _obligationIds - Obligations the baseline must try to cover.
 * @returns A plan. Infeasible baselines stay infeasible rather than borrowing invisibly.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function buildBaseline(
  _baseline: BaselineId,
  _snapshot: ProjectionInput,
  _obligationIds: readonly string[],
): FundingPlan {
  return notImplemented("lib/finance/baselines.ts");
}
