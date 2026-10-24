/**
 * @module
 * Day-level cash-flow projector.
 *
 * Pure: the same snapshot always produces the same rows. No clock, no randomness,
 * no network, no language model. The protected lane ignores unconfirmed inflows.
 * The conditional lane includes them. `policyBreaches` follows the explained lane.
 */
import type { DailyForecast } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { assertProjectable, normalizeSnapshot } from "@/lib/finance/snapshot";
import { simulate } from "@/lib/finance/simulate";
import type { ProjectionInput } from "@/lib/finance/types";

export type { ProjectionInput } from "@/lib/finance/types";

/**
 * Projects one row per scenario day from `asOfDate` through the horizon.
 *
 * @param input - Versioned snapshot slice. `plannedActions` optional. An unbalanced transfer throws.
 * @returns Ascending rows. A policy breach is reported on the day it happens in the explained lane.
 * @throws FinanceError when the ledger cannot be projected. No partial forecast is returned.
 * Side effects: none.
 */
export function projectDailyBalances(input: ProjectionInput): DailyForecast[] {
  assertProjectable(input);
  const snapshot = normalizeSnapshot(input);
  const timing = "buffer" as const;
  const conditional = simulate(snapshot, {
    includeUnverifiedInflows: true,
    paymentTiming: timing,
    actions: snapshot.plannedActions,
    paymentDateOverrides: snapshot.paymentDateOverrides,
  });
  const protectedLane = simulate(snapshot, {
    includeUnverifiedInflows: false,
    paymentTiming: timing,
    actions: snapshot.plannedActions,
    paymentDateOverrides: snapshot.paymentDateOverrides,
  });
  const explained = snapshot.explainedLane === "protected" ? protectedLane : conditional;

  return explained.map((day, index) => {
    const protectedDay = protectedLane[index];
    const conditionalDay = conditional[index];
    const events = [...day.events];
    if (
      snapshot.explainedLane === "conditional" &&
      protectedDay &&
      protectedDay.policyBreaches.length > 0
    ) {
      events.push(`Protected lane shortfall on ${day.date}.`);
    }
    return {
      date: day.date,
      checkingClosingCents: cents(day.checkingClosingCents),
      savingsClosingCents: cents(day.savingsClosingCents),
      protectedClosingCents: cents(protectedDay?.checkingClosingCents ?? day.checkingClosingCents),
      conditionalClosingCents: cents(
        conditionalDay?.checkingClosingCents ?? day.checkingClosingCents,
      ),
      events,
      policyBreaches: day.policyBreaches,
    };
  });
}
