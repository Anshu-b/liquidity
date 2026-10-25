/**
 * @module
 * Display helper for studio cents. The brand lives in `@/lib/contracts`.
 */
import { cents, formatUsd } from "@/lib/contracts";

/**
 * @param amount - Integer cents from the studio view.
 * @returns A dollar string. Does not round a fractional cent.
 * Side effects: none.
 */
export function usd(amount: number): string {
  return formatUsd(cents(amount));
}

/**
 * Goal and balance display.
 *
 * @param amount - Integer cents from the studio view.
 * @returns Dollars with a trailing `.00` removed. `$1,873.97` stays exact when this is not used.
 *   A non-integer cent is rejected by `formatUsd` the same way `usd` rejects it.
 * Side effects: none.
 */
export function usdWhole(amount: number): string {
  const text = usd(amount);
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}
