/**
 * @module
 * Picks a checking or savings series out of server forecast rows.
 * Closing cents and floors are copied. This file does not project cash.
 */

/** One server forecast row the chart is allowed to read. */
export interface ForecastAccountDay {
  date: string;
  checkingClosingCents: number;
  savingsClosingCents: number;
}

/**
 * Selects the account a chart is drawing.
 *
 * @param day - A forecast point from `POST /api/scenario-preview`. Cents are integer.
 * @param account - `checking` or `savings`.
 * @param floors - Reserve floors in cents for the lane.
 * @returns The same date, that account's closing cents, and that account's floor.
 * Side effects: none.
 */
export function selectForecastAccount(
  day: ForecastAccountDay,
  account: "checking" | "savings",
  floors: { checkingFloorCents: number; savingsFloorCents: number },
): { date: string; amountCents: number; floorCents: number; belowFloor: boolean } {
  const amountCents = account === "savings" ? day.savingsClosingCents : day.checkingClosingCents;
  const floorCents = account === "savings" ? floors.savingsFloorCents : floors.checkingFloorCents;
  return {
    date: day.date,
    amountCents,
    floorCents,
    belowFloor: amountCents < floorCents,
  };
}
