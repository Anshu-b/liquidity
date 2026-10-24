/**
 * @module
 * Integer-cent checks for values the Next handler asks Convex to store.
 * This is not the finance engine. It does not add, allocate, or round.
 */

/** One forecast day's cent fields. */
export interface ForecastCents {
  checkingClosingCents: number;
  savingsClosingCents: number;
  protectedClosingCents: number;
  conditionalClosingCents: number;
}

/** The cent-bearing parts of a stored plan. */
export interface PlanCents {
  estimatedCostCents: number | null;
  actions: readonly { amountCents: number }[];
  costBreakdown: Readonly<Record<string, number>>;
  forecast: readonly ForecastCents[];
}

/**
 * Reports whether a finite number is a safe integer. Cents must be.
 *
 * @param value - Candidate cent amount.
 * @returns True for safe integers, including zero and negatives.
 * Side effects: none.
 */
export function isSafeCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

/**
 * Checks every cent field on a plan and its forecast.
 *
 * @param plan - Plan the handler wants stored.
 * @returns False when any cent field is missing, fractional, or not a safe integer.
 * `estimatedCostCents` may be null. It may not be a float.
 * Side effects: none.
 */
export function planCentsAreIntegers(plan: PlanCents): boolean {
  if (plan.estimatedCostCents !== null && !isSafeCents(plan.estimatedCostCents)) return false;
  if (!plan.actions.every((action) => isSafeCents(action.amountCents))) return false;
  if (!Object.values(plan.costBreakdown).every((cents) => isSafeCents(cents))) return false;
  return plan.forecast.every(
    (day) =>
      isSafeCents(day.checkingClosingCents) &&
      isSafeCents(day.savingsClosingCents) &&
      isSafeCents(day.protectedClosingCents) &&
      isSafeCents(day.conditionalClosingCents),
  );
}
