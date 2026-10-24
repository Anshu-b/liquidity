/**
 * @module
 * Display formatters for the demo.
 * Money itself is formatted with `formatUsd` from `@/lib/contracts`.
 * Dates are read as `YYYY-MM-DD` calendar dates so a local timezone cannot
 * shift November 5 onto November 4.
 */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats a scenario date as `Fri Oct 30`.
 *
 * @param iso - `YYYY-MM-DD`.
 * @returns A short calendar label, or the original string when it is not a date.
 * Side effects: none.
 */
export function formatShortDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) {
    return iso;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) {
    return iso;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return `${WEEKDAYS[utc.getUTCDay()]} ${MONTHS[month - 1]} ${day}`;
}

/**
 * Formats a scenario date as `Sat Oct 24, 2026`.
 *
 * @param iso - `YYYY-MM-DD`.
 * @returns A long calendar label.
 * Side effects: none.
 */
export function formatLongDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) {
    return iso;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) {
    return iso;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return `${WEEKDAYS[utc.getUTCDay()]} ${MONTHS[month - 1]} ${day}, ${year}`;
}

/**
 * Formats an ISO timestamp on the scenario clock as `19:42:31 UTC`.
 *
 * @param iso - ISO-8601 timestamp.
 * @returns Hours, minutes, and seconds in UTC.
 * Side effects: none.
 */
export function formatScenarioTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  const hours = parsed.getUTCHours().toString().padStart(2, "0");
  const minutes = parsed.getUTCMinutes().toString().padStart(2, "0");
  const seconds = parsed.getUTCSeconds().toString().padStart(2, "0");
  return `${hours}:${minutes}:${seconds} UTC`;
}

/**
 * Formats a decimal annual rate using integer basis points.
 *
 * @param rate - Decimal annual rate. `0.0375` is 3.75%. `0.095` is 9.5%.
 * @returns A percent string with up to two fraction digits.
 * Side effects: none.
 */
export function formatAnnualRate(rate: number): string {
  const basisPoints = Math.round(rate * 10_000);
  const whole = Math.trunc(basisPoints / 100);
  const fraction = Math.abs(basisPoints % 100);
  if (fraction === 0) {
    return `${whole}%`;
  }
  if (fraction % 10 === 0) {
    return `${whole}.${fraction / 10}%`;
  }
  return `${whole}.${fraction.toString().padStart(2, "0")}%`;
}

/**
 * Formats a ratio as a percent with one decimal place.
 *
 * @param numerator - Integer cents, or any integer in the same unit as `denominator`.
 * @param denominator - Non-zero integer in that same unit.
 * @returns For example `27.6%`. `Not provided` when the denominator is 0.
 * Side effects: none.
 */
export function formatRatio(numerator: number, denominator: number): string {
  if (denominator === 0) {
    return "Not provided";
  }
  const tenths = Math.round((numerator / denominator) * 1000);
  const whole = Math.trunc(tenths / 10);
  const fraction = Math.abs(tenths % 10);
  return `${whole}.${fraction}%`;
}
