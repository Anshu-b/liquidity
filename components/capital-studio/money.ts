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
