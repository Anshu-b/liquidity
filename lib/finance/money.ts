/**
 * @module
 * Cent arithmetic that encodes a financial rounding rule.
 *
 * Branding, addition, subtraction, and display live in `@/lib/contracts`.
 * This file is for proportional allocation, day-count factors, and rounding
 * at a currency boundary. Agent A implements it. The stub does not round.
 */
import type { AnnualRate, Cents } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * Splits `total` across integer weights and distributes the leftover cent.
 *
 * @param _total - Amount to allocate, in cents.
 * @param _weights - Non-negative integer weights. The result length matches this array.
 * @returns Parts that sum to `total`.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function allocateCents(_total: Cents, _weights: readonly number[]): Cents[] {
  return notImplemented("lib/finance/money.ts");
}

/**
 * Illustrative simple interest: `principal * rate * days / 365`, rounded to cents
 * by a rule Agent A documents next to the implementation.
 *
 * @param _principalCents - Principal in cents.
 * @param _annualRate - Decimal annual rate. `0.095` means 9.5%.
 * @param _days - Day count. Not a year fraction computed with floating dates.
 * @returns Interest in cents. The sign matches the principal.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function simpleInterestCents(
  _principalCents: Cents,
  _annualRate: AnnualRate,
  _days: number,
): Cents {
  return notImplemented("lib/finance/money.ts");
}
