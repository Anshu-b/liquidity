/**
 * @module
 * Scenario-calendar business days.
 *
 * Weekends and US federal bank holidays shift settlement and the payment buffer.
 * A date is built with `Date.UTC` from its year, month, and day. It is never
 * parsed with `new Date("YYYY-MM-DD")`, which some hosts treat as UTC midnight
 * and then shift into the previous local day.
 */
import { isoDate, type IsoDate } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";

const DAY_MS = 86_400_000;
const holidayCache = new Map<number, Set<string>>();

/**
 * @param day - Branded scenario date.
 * @returns A UTC date at midnight for that calendar day.
 * Side effects: none.
 */
function utcMidnight(day: IsoDate): Date {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const dayOfMonth = Number(day.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, dayOfMonth));
}

/**
 * @param date - UTC midnight.
 * @returns The branded scenario date.
 * Side effects: none.
 */
function fromUtc(date: Date): IsoDate {
  const year = date.getUTCFullYear().toString().padStart(4, "0");
  const month = (date.getUTCMonth() + 1).toString().padStart(2, "0");
  const day = date.getUTCDate().toString().padStart(2, "0");
  return isoDate(`${year}-${month}-${day}`);
}

/**
 * Moves a calendar date by a signed number of days.
 *
 * @param day - Starting scenario date.
 * @param days - Calendar days to add. Negative walks backward.
 * @returns The resulting scenario date.
 * Side effects: none.
 */
export function addCalendarDays(day: IsoDate, days: number): IsoDate {
  if (!Number.isInteger(days)) {
    throw new FinanceError("bad_day_count", "Calendar day offset must be an integer.");
  }
  const date = utcMidnight(day);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

/**
 * Calendar days from `start` to `end`. October 28 to October 29 is `1`.
 *
 * @param start - Earlier or later scenario date.
 * @param end - The other scenario date.
 * @returns `end − start` in calendar days.
 * Side effects: none.
 */
export function calendarDaysBetween(start: IsoDate, end: IsoDate): number {
  return Math.round((utcMidnight(end).getTime() - utcMidnight(start).getTime()) / DAY_MS);
}

/**
 * @param left - First scenario date.
 * @param right - Second scenario date.
 * @returns The earlier date.
 * Side effects: none.
 */
export function earlierDate(left: IsoDate, right: IsoDate): IsoDate {
  return left <= right ? left : right;
}

/**
 * @param left - First scenario date.
 * @param right - Second scenario date.
 * @returns The later date.
 * Side effects: none.
 */
export function laterDate(left: IsoDate, right: IsoDate): IsoDate {
  return left >= right ? left : right;
}

/**
 * Inclusive list of scenario dates from `start` through `start + count` days.
 * A 60-day horizon that begins on October 24 ends on December 23 and has 61 rows.
 *
 * @param start - First day, included.
 * @param count - Non-negative number of days after `start`. The end day is included.
 * @returns Ascending scenario dates.
 * Side effects: none.
 */
export function eachDateInclusive(start: IsoDate, count: number): IsoDate[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new FinanceError("bad_day_count", "Horizon length must be a non-negative integer.");
  }
  const dates: IsoDate[] = [];
  for (let offset = 0; offset <= count; offset += 1) {
    dates.push(addCalendarDays(start, offset));
  }
  return dates;
}

/**
 * @param year - Full year.
 * @param monthIndex - 0-based month.
 * @param weekday - `0` Sunday through `6` Saturday.
 * @param n - 1-based occurrence.
 * @returns Day of month.
 * Side effects: none.
 */
function nthWeekday(year: number, monthIndex: number, weekday: number, n: number): number {
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  return 1 + ((weekday - firstWeekday + 7) % 7) + (n - 1) * 7;
}

/**
 * @param year - Full year.
 * @param monthIndex - 0-based month.
 * @param weekday - `0` Sunday through `6` Saturday.
 * @returns Day of month for the last such weekday.
 * Side effects: none.
 */
function lastWeekday(year: number, monthIndex: number, weekday: number): number {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  return last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
}

/**
 * Saturday holidays are observed Friday. Sunday holidays are observed Monday.
 *
 * @param year - Full year of the legal holiday.
 * @param monthIndex - 0-based month.
 * @param day - Day of month.
 * @returns The observed calendar date, which may fall in an adjacent year.
 * Side effects: none.
 */
function observed(year: number, monthIndex: number, day: number): IsoDate {
  const date = new Date(Date.UTC(year, monthIndex, day));
  const weekday = date.getUTCDay();
  if (weekday === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  } else if (weekday === 0) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return fromUtc(date);
}

/**
 * US federal bank holidays observed in `year`, including a New Year's Day that
 * is observed on the previous December 31.
 *
 * @param year - Calendar year being tested.
 * @returns ISO date strings. Not branded; used only as a membership set.
 * Side effects: fills an in-memory cache for the process. The set is deterministic.
 */
function holidaysFor(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) {
    return cached;
  }
  const dates = new Set<string>();
  for (const candidateYear of [year - 1, year, year + 1]) {
    const fixed = [
      observed(candidateYear, 0, 1),
      observed(candidateYear, 5, 19),
      observed(candidateYear, 6, 4),
      observed(candidateYear, 10, 11),
      observed(candidateYear, 11, 25),
    ];
    const floating = [
      isoDate(
        `${candidateYear}-01-${nthWeekday(candidateYear, 0, 1, 3).toString().padStart(2, "0")}`,
      ),
      isoDate(
        `${candidateYear}-02-${nthWeekday(candidateYear, 1, 1, 3).toString().padStart(2, "0")}`,
      ),
      isoDate(
        `${candidateYear}-05-${lastWeekday(candidateYear, 4, 1).toString().padStart(2, "0")}`,
      ),
      isoDate(
        `${candidateYear}-09-${nthWeekday(candidateYear, 8, 1, 1).toString().padStart(2, "0")}`,
      ),
      isoDate(
        `${candidateYear}-10-${nthWeekday(candidateYear, 9, 1, 2).toString().padStart(2, "0")}`,
      ),
      isoDate(
        `${candidateYear}-11-${nthWeekday(candidateYear, 10, 4, 4).toString().padStart(2, "0")}`,
      ),
    ];
    for (const day of [...fixed, ...floating]) {
      if (day.startsWith(String(year))) {
        dates.add(day);
      }
    }
  }
  holidayCache.set(year, dates);
  return dates;
}

/**
 * @param day - Scenario date.
 * @returns True when a bank transfer can settle. False on Saturday, Sunday, and US federal bank holidays.
 * Side effects: none.
 */
export function isBusinessDay(day: IsoDate): boolean {
  const weekday = utcMidnight(day).getUTCDay();
  if (weekday === 0 || weekday === 6) {
    return false;
  }
  return !holidaysFor(Number(day.slice(0, 4))).has(day);
}

/**
 * Walks backward `count` business days. The start date itself is not counted.
 * `businessDaysBefore(2026-11-02, 2)` is `2026-10-29`.
 *
 * @param day - Starting scenario date.
 * @param count - Non-negative business-day count. `0` returns `day`.
 * @returns The resulting scenario date.
 * @throws FinanceError `bad_day_count` when `count` is not a non-negative integer.
 * Side effects: none.
 */
export function businessDaysBefore(day: IsoDate, count: number): IsoDate {
  if (!Number.isInteger(count) || count < 0) {
    throw new FinanceError("bad_day_count", "Business-day count must be a non-negative integer.");
  }
  let cursor = day;
  let remaining = count;
  while (remaining > 0) {
    cursor = addCalendarDays(cursor, -1);
    if (isBusinessDay(cursor)) {
      remaining -= 1;
    }
  }
  return cursor;
}

/**
 * Adds business days for settlement lag. The start date itself is not counted.
 * US equity sales in the scenario are T+1, so `addBusinessDays(tradeDate, 1)` is settlement.
 *
 * @param day - Trade or initiation date. A weekend start still walks forward to business days.
 * @param businessDays - Non-negative lag. A savings transfer in the scenario uses 1.
 * @returns Settlement date.
 * @throws FinanceError `bad_day_count` when the lag is not a non-negative integer.
 * Side effects: none.
 */
export function addBusinessDays(day: IsoDate, businessDays: number): IsoDate {
  if (!Number.isInteger(businessDays) || businessDays < 0) {
    throw new FinanceError("bad_day_count", "Business-day lag must be a non-negative integer.");
  }
  let cursor = day;
  let remaining = businessDays;
  while (remaining > 0) {
    cursor = addCalendarDays(cursor, 1);
    if (isBusinessDay(cursor)) {
      remaining -= 1;
    }
  }
  return cursor;
}

/**
 * First business day on or after `day`.
 *
 * @param day - Scenario date that may be a weekend or holiday.
 * @returns `day` when it is already a business day.
 * Side effects: none.
 */
export function nextBusinessDayOnOrAfter(day: IsoDate): IsoDate {
  let cursor = day;
  while (!isBusinessDay(cursor)) {
    cursor = addCalendarDays(cursor, 1);
  }
  return cursor;
}

/**
 * Last business day strictly before `day`.
 * Rent buffered to Thursday October 29 must be prefunded by Wednesday October 28.
 *
 * @param day - The day cash must already be in place. Not counted.
 * @returns The previous business day.
 * Side effects: none.
 */
export function previousBusinessDay(day: IsoDate): IsoDate {
  let cursor = addCalendarDays(day, -1);
  while (!isBusinessDay(cursor)) {
    cursor = addCalendarDays(cursor, -1);
  }
  return cursor;
}
