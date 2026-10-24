/**
 * @module
 * Scenario-calendar business days.
 *
 * Weekends and US federal bank holidays shift settlement and the payment buffer.
 * Do not parse `YYYY-MM-DD` with the host local timezone. Agent A owns the
 * holiday list. This stub does not guess one.
 */
import type { IsoDate } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @param _day - Scenario date.
 * @returns True when a bank transfer can settle on that date.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function isBusinessDay(_day: IsoDate): boolean {
  return notImplemented("lib/finance/dates.ts");
}

/**
 * Walks backward `count` business days.
 *
 * @param _day - Starting scenario date. The start itself is not counted.
 * @param _count - Positive number of business days. Alex's rent buffer uses 2.
 * @returns The resulting scenario date.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function businessDaysBefore(_day: IsoDate, _count: number): IsoDate {
  return notImplemented("lib/finance/dates.ts");
}

/**
 * Adds business days for settlement lag. US equity sales in the scenario are T+1.
 *
 * @param _day - Trade or initiation date.
 * @param _businessDays - Lag. A savings transfer in the scenario uses 1 unless a live sandbox says otherwise.
 * @returns Settlement date.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function addBusinessDays(_day: IsoDate, _businessDays: number): IsoDate {
  return notImplemented("lib/finance/dates.ts");
}
