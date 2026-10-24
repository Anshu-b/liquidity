/**
 * @module
 * Renders an integer cent amount as USD.
 * Uses tabular lining figures from IBM Plex Mono. Does not animate the number.
 */
import { cents, formatUsd } from "@/lib/contracts";
import type { Cents } from "@/lib/contracts";

/** Props for `MoneyAmount`. Pass cents, never a dollar float. */
export interface MoneyAmountProps {
  /** Integer cents. `151900` renders as `$1,519.00`. */
  amountCents: Cents | number;
  /** Optional accessible name when the surrounding text does not say what the figure is. */
  label?: string;
}

/**
 * Formats a cent amount.
 *
 * @param props - The cent amount and an optional accessible label.
 * @returns A `<data>` element whose `value` is the raw integer cents.
 * @throws If `amountCents` is not a safe integer.
 * Side effects: none.
 */
export function MoneyAmount({ amountCents, label }: MoneyAmountProps) {
  const value = cents(amountCents);
  return (
    <data
      value={value}
      aria-label={label}
      className="font-mono text-base tabular-nums tracking-tight text-ink"
    >
      {formatUsd(value)}
    </data>
  );
}
