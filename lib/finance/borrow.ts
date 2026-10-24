/**
 * @module
 * Borrowing comparison for Capital Studio.
 *
 * An existing approved line can be a candidate. A hypothetical HELOC cannot.
 * Interest is illustrative simple daily accrual. A 25% market drop must be
 * re-checked against the collateral covenant. Agent A implements this file.
 */
import type { AnnualRate, Cents, FinancialAccount, UnitRatio } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** Illustrative draw on one existing facility, plus the stressed collateral check. */
export interface BorrowQuote {
  facilityId: string;
  principalCents: Cents;
  interestCents: Cents;
  stressedCollateralOk: boolean;
  warnings: string[];
}

/**
 * @param _facility - Account with `fundingEligible` and credit terms.
 * @param _principalCents - Amount drawn, in cents. Must not exceed available credit.
 * @param _annualRate - Decimal APR.
 * @param _days - Accrual days in the comparison window.
 * @param _marketDrop - Stress ratio. Jordan's demo uses `0.25`.
 * @returns The quote. `stressedCollateralOk` false means the plan must not treat the line as safe under that stress.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function quoteExistingDraw(
  _facility: FinancialAccount,
  _principalCents: Cents,
  _annualRate: AnnualRate,
  _days: number,
  _marketDrop: UnitRatio,
): BorrowQuote {
  return notImplemented("lib/finance/borrow.ts");
}
