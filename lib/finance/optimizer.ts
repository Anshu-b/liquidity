/**
 * @module
 * Deterministic candidate generator.
 *
 * Enumerate at most 25 candidates: checking then savings, savings then checking,
 * specific-lot sales ordered by estimated incremental tax, an approved existing
 * line, and a few hybrids. Amounts are integer cents. Rank with
 * `FUNDING_RANKING_POLICY`. Do not claim global optimality. Agent A implements this file.
 */
import type { FundingDecision, IsoDate } from "@/lib/contracts";
import type { ProjectionInput } from "@/lib/finance/project";
import { notImplemented } from "@/lib/stub";

/** Knobs that correspond to `POST /api/plan`. Amounts are cents. */
export interface OptimizeInput extends ProjectionInput {
  obligationIds: readonly string[];
  override?: {
    purchaseAmountCents?: number;
    purchaseDueOn?: IsoDate;
    repaymentMonths?: number;
    checkingFloorCents?: number;
    savingsFloorCents?: number;
  };
}

/**
 * @param _input - Snapshot, obligations, and optional overrides.
 * @returns The selected plan, the enumerated candidates, the forecast, and exclusions.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none. In particular this function must not write a work item.
 */
export function optimizeFunding(_input: OptimizeInput): FundingDecision {
  return notImplemented("lib/finance/optimizer.ts");
}
