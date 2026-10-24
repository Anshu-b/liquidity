/**
 * @module
 * Cent rounding, proportional allocation, simple interest, and forgone yield.
 *
 * Branding and addition live in `@/lib/contracts`. This file is the currency
 * boundary: a formula may use a float or a bigint internally, and exactly one
 * rounding step produces the cent that gets stored.
 */
import type { AnnualRate, Cents } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";

/**
 * Divides `numerator` by `denominator` and rounds half away from zero.
 * Both inputs are integers. The result is an integer.
 *
 * @param numerator - Signed integer numerator.
 * @param denominator - Non-zero integer denominator.
 * @returns The rounded quotient.
 * @throws FinanceError `division_by_zero` when the denominator is 0.
 * Side effects: none.
 */
export function roundDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new FinanceError("division_by_zero", "Cannot divide cents by zero.");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  const quotient = absoluteNumerator / absoluteDenominator;
  const remainder = absoluteNumerator % absoluteDenominator;
  const rounded = remainder * 2n >= absoluteDenominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

/**
 * Rounds a finite number to the nearest integer, half away from zero.
 * Used once, at the forgone-yield boundary. Interest uses `roundDiv` instead.
 *
 * @param value - Finite dollar-cent quantity still in fractional form.
 * @returns The integer cent.
 * @throws FinanceError `non_finite` when `value` is NaN or infinite.
 * Side effects: none.
 */
export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) {
    throw new FinanceError("non_finite", "Cannot round a non-finite cent amount.");
  }
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value));
}

/**
 * Scales a 0..1 ratio to parts per million.
 * `0.095` becomes `95000`. The seeds' rates are exact at this scale.
 *
 * @param ratio - Decimal ratio such as an APR, APY, or tax rate.
 * @returns Integer parts per million.
 * @throws FinanceError `bad_ratio` when the ratio is not finite.
 * Side effects: none.
 */
export function ratioMicro(ratio: number): bigint {
  if (!Number.isFinite(ratio)) {
    throw new FinanceError("bad_ratio", "A rate or ratio must be a finite decimal.");
  }
  return BigInt(Math.round(ratio * 1_000_000));
}

/**
 * Applies `ratio` to an integer cent amount and rounds half away from zero.
 *
 * @param amount - Integer cents.
 * @param ratio - Decimal multiplier, for example `0.15` for a 15% tax.
 * @returns Rounded cents.
 * Side effects: none.
 */
export function applyRatio(amount: number, ratio: number): number {
  return Number(roundDiv(BigInt(amount) * ratioMicro(ratio), 1_000_000n));
}

/**
 * Applies `ratio` and rounds toward zero. Borrowing capacity uses this so a
 * covenant is not overstated by a fractional cent.
 *
 * @param amount - Non-negative integer cents.
 * @param ratio - Decimal multiplier in `0..1`.
 * @returns Floored cents.
 * Side effects: none.
 */
export function applyRatioFloor(amount: number, ratio: number): number {
  if (amount < 0) {
    throw new FinanceError(
      "negative_capacity",
      "Borrowing capacity is computed on a non-negative value.",
    );
  }
  return Number((BigInt(amount) * ratioMicro(ratio)) / 1_000_000n);
}

/**
 * Splits `total` across integer weights. The parts are integers and sum to `total`.
 * Leftover cents go to the largest fractional remainders. A tie goes to the
 * earlier weight so the split does not depend on object key order.
 *
 * @param total - Amount to allocate, in cents. May be negative.
 * @param weights - Non-negative integer weights. The result length matches this array.
 * @returns Parts that sum to `total`.
 * @throws FinanceError when a weight is negative or a non-zero total meets all-zero weights.
 * Side effects: none.
 */
export function allocateCents(total: Cents, weights: readonly number[]): Cents[] {
  if (weights.some((weight) => !Number.isSafeInteger(weight) || weight < 0)) {
    throw new FinanceError("bad_weight", "Allocation weights must be non-negative safe integers.");
  }
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weights.length === 0) {
    if (total === 0) {
      return [];
    }
    throw new FinanceError("empty_weights", "Cannot allocate cents across no weights.");
  }
  if (weightSum === 0) {
    if (total === 0) {
      return weights.map(() => cents(0));
    }
    throw new FinanceError(
      "zero_weights",
      "Cannot allocate a non-zero amount across zero weights.",
    );
  }

  const denominator = BigInt(weightSum);
  const bases = weights.map((weight) => Number((BigInt(total) * BigInt(weight)) / denominator));
  const allocated = bases.reduce((sum, part) => sum + part, 0);
  let leftover = total - allocated;
  const direction = leftover >= 0 ? 1 : -1;
  leftover = Math.abs(leftover);

  const remainderOrder = weights
    .map((weight, index) => ({
      index,
      remainder: (BigInt(total) * BigInt(weight)) % denominator,
    }))
    .sort((left, right) => {
      if (left.remainder === right.remainder) {
        return left.index - right.index;
      }
      return left.remainder > right.remainder ? -1 : 1;
    });

  let cursor = 0;
  while (leftover > 0) {
    const target = remainderOrder[cursor % remainderOrder.length];
    if (!target) {
      break;
    }
    bases[target.index] = (bases[target.index] ?? 0) + direction;
    leftover -= 1;
    cursor += 1;
  }

  return bases.map((part) => cents(part));
}

/**
 * Illustrative simple interest: `principal × rate × days / 365`, rounded half
 * away from zero to a cent. The rate is scaled to parts per million first so
 * `0.095` does not drift through a binary float.
 *
 * @param principalCents - Principal in cents. The sign of the result matches it.
 * @param annualRate - Decimal annual rate. `0.095` means 9.5%.
 * @param days - Actual-day count. Not a year fraction taken from `Date` objects.
 * @returns Interest in cents.
 * @throws FinanceError `bad_day_count` when `days` is not a non-negative integer.
 * Side effects: none.
 */
export function simpleInterestCents(
  principalCents: Cents,
  annualRate: AnnualRate,
  days: number,
): Cents {
  if (!Number.isInteger(days) || days < 0) {
    throw new FinanceError("bad_day_count", "Interest day count must be a non-negative integer.");
  }
  if (days === 0 || principalCents === 0) {
    return cents(0);
  }
  const numerator = BigInt(principalCents) * ratioMicro(annualRate) * BigInt(days);
  return cents(Number(roundDiv(numerator, 1_000_000n * 365n)));
}

/**
 * Forgone pre-tax savings yield: `principal × ((1 + apy) ^ (days / 365) − 1)`.
 * The power is computed in floating point and rounded once at the cent.
 * No tax haircut is applied; the seed does not give a marginal rate on interest.
 *
 * @param principalCents - Amount that left savings, in cents.
 * @param apy - Decimal annual percentage yield. `0.0375` is 3.75%.
 * @param days - Calendar days the principal is out of savings before it is spent.
 * @returns Non-negative cents of yield given up. Zero when `days` or principal is 0.
 * @throws FinanceError `bad_day_count` when `days` is not a non-negative integer.
 * Side effects: none.
 */
export function forgoneYieldCents(principalCents: Cents, apy: AnnualRate, days: number): Cents {
  if (!Number.isInteger(days) || days < 0) {
    throw new FinanceError("bad_day_count", "Yield day count must be a non-negative integer.");
  }
  if (days === 0 || principalCents === 0 || apy === 0) {
    return cents(0);
  }
  const growth = Math.pow(1 + apy, days / 365) - 1;
  return cents(roundHalfAwayFromZero(principalCents * growth));
}
