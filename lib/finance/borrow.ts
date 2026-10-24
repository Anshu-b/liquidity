/**
 * @module
 * Borrowing comparison for Capital Studio.
 *
 * An existing approved line can be a candidate. A hypothetical HELOC cannot.
 * Interest is illustrative simple daily accrual. A market drop is re-checked
 * against the collateral covenant. Crypto is never eligible collateral.
 */
import type { AnnualRate, Cents, FinancialAccount, UnitRatio } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";
import { applyRatioFloor, simpleInterestCents } from "@/lib/finance/money";

/** One account pledged to a line, already marked to the plan's prices. */
export interface CollateralPosition {
  accountId: string;
  marketValueCents: number;
  /** Proceeds this plan sells out of the account. Reduces borrowing capacity. */
  soldProceedsCents?: number;
  /** Crypto and other ineligible marks are reported and then ignored. */
  ineligible?: boolean;
}

/** Illustrative draw on one existing facility, plus the stressed collateral check. */
export interface BorrowQuote {
  facilityId: string;
  principalCents: Cents;
  interestCents: Cents;
  stressedCollateralOk: boolean;
  /** Cents the line can still support after the stress and after sales. Null when no covenant was configured. */
  stressedCapacityCents: Cents | null;
  warnings: string[];
}

/**
 * Quotes a draw that must not exceed available credit.
 * Stressed capacity is `floor(maxLtv × stressed collateral)`. Collateral is the
 * sum of eligible pledged accounts, minus sale proceeds, then haircut when the
 * caller's mark is not already at the stress ratio. Capacity uses floor so a
 * fractional cent cannot authorize another dollar.
 *
 * @param facility - Account with available credit and, when secured, `creditTerms.maxLtv`.
 * @param principalCents - Amount drawn, in cents. Must not exceed available credit.
 * @param annualRate - Decimal APR. `0.095` is 9.5%.
 * @param days - Accrual days in the comparison window. `0` means no credible repayment period.
 * @param marketDrop - Stress ratio applied when the collateral mark is still unstressed. Jordan's demo uses `0.25`.
 * @param collateral - Pledged positions. Omit only when the facility has no LTV covenant.
 * @param marksAlreadyStressed - True when `collateral` market values were already haircut by at least `marketDrop`.
 * @returns The quote. `stressedCollateralOk` false means the plan must not treat the line as safe under that stress.
 * @throws FinanceError `over_limit` when the draw exceeds available credit. The draw is not clamped.
 * @throws FinanceError `bad_draw` when the principal is negative.
 * Side effects: none.
 */
export function quoteExistingDraw(
  facility: FinancialAccount,
  principalCents: Cents,
  annualRate: AnnualRate,
  days: number,
  marketDrop: UnitRatio,
  collateral?: readonly CollateralPosition[],
  marksAlreadyStressed = false,
): BorrowQuote {
  if (!Number.isSafeInteger(principalCents) || principalCents < 0) {
    throw new FinanceError(
      "bad_draw",
      "A draw principal must be a non-negative integer number of cents.",
    );
  }
  const available = facility.availableCreditCents ?? 0;
  if (principalCents > available) {
    throw new FinanceError(
      "over_limit",
      `Draw of ${principalCents} cents exceeds available credit of ${available} cents on ${facility.id}.`,
    );
  }

  const warnings: string[] = [];
  if (facility.creditTerms?.rateVariability === "variable") {
    warnings.push("variable_rate");
  }
  if (days <= 0) {
    warnings.push("no_repayment_source");
  }
  const interest = days > 0 ? simpleInterestCents(principalCents, annualRate, days) : cents(0);

  const maxLtv = facility.creditTerms?.maxLtv;
  if (maxLtv === undefined) {
    return {
      facilityId: facility.id,
      principalCents: cents(principalCents),
      interestCents: interest,
      stressedCollateralOk: true,
      stressedCapacityCents: null,
      warnings,
    };
  }

  if (!collateral) {
    warnings.push("collateral_market_value_missing");
    return {
      facilityId: facility.id,
      principalCents: cents(principalCents),
      interestCents: interest,
      stressedCollateralOk: false,
      stressedCapacityCents: cents(0),
      warnings,
    };
  }

  let eligible = 0;
  let ignoredCrypto = false;
  for (const position of collateral) {
    if (position.ineligible) {
      ignoredCrypto = true;
      continue;
    }
    const sold = position.soldProceedsCents ?? 0;
    eligible += Math.max(0, position.marketValueCents - sold);
  }
  if (ignoredCrypto) {
    warnings.push("crypto_not_collateral");
  }

  const stressed = marksAlreadyStressed ? eligible : applyRatioFloor(eligible, 1 - marketDrop);
  const capacity = Math.min(available, applyRatioFloor(stressed, maxLtv));
  const ok = principalCents <= capacity;
  if (!ok) {
    warnings.push("stress_covenant_breach");
  }
  return {
    facilityId: facility.id,
    principalCents: cents(principalCents),
    interestCents: interest,
    stressedCollateralOk: ok,
    stressedCapacityCents: cents(capacity),
    warnings,
  };
}
