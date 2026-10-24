/**
 * @module
 * Landing date and rate labels.
 * Copied in spirit from the demo formatters so this feature does not import the demo.
 * Dates are calendar dates, not local-timezone instants.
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
 * Formats `YYYY-MM-DD` as `Fri Oct 30`.
 *
 * @param iso - Scenario date.
 * @returns A short label.
 * Side effects: none.
 */
export function formatShortDate(iso: string): string {
  const [yearText, monthText, dayText] = iso.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (!year || !month || !day) {
    return iso;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return `${WEEKDAYS[utc.getUTCDay()]} ${MONTHS[month - 1]} ${day}`;
}

/**
 * Formats a decimal annual rate.
 *
 * @param rate - `0.095` is 9.5%.
 * @returns A percent string.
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
