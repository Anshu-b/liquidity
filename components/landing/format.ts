/**
 * @module
 * Landing date, rate, and illustration labels.
 * Copied in spirit from the demo formatters so this feature does not import the demo.
 * Dates are calendar dates, not local-timezone instants.
 * Money stays integer cents until a formatter runs. The homepage uses
 * `formatIllustrationUsd`, which drops a trailing `.00` and keeps a remainder.
 * `formatWholeDollars` drops leftover cents and does not throw.
 */
import { cents, formatUsd } from "@/lib/contracts";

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
 * Formats integer cents as whole dollars for the landing illustration.
 *
 * @param amountCents - Integer cents. `180000` is one thousand eight hundred dollars.
 *   A leftover cent is dropped. A non-finite value has no dollar amount.
 * @returns `$1,800` with grouping and no cents, or `-$625` when negative. `$0` when
 *   `amountCents` is not finite. Does not throw.
 * Side effects: none.
 */
export function formatWholeDollars(amountCents: number): string {
  if (!Number.isFinite(amountCents)) return "$0";
  const negative = amountCents < 0;
  const dollars = Math.trunc(Math.abs(amountCents) / 100);
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `$${grouped}`;
  return negative ? `-${text}` : text;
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

/**
 * Formats fixture cents for a homepage balance, floor, paycheck, or scenario amount.
 *
 * @param amountCents - Integer cents from a fixture. `180000` is `$1,800`. `21150` is `$211.50`.
 * @returns Whole dollars with no trailing `.00`. A remainder keeps two digits, including `$0.05`.
 * @throws If `amountCents` is not a safe integer.
 * Side effects: none.
 */
export function formatIllustrationUsd(amountCents: number): string {
  const text = formatUsd(cents(amountCents));
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}
