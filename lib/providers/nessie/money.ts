/**
 * @module
 * Converts Nessie dollar amounts to integer cents.
 * Nessie publishes `balance` and `amount` as JSON numbers of dollars.
 */
import type { Cents } from "@/lib/contracts";

/**
 * Converts a dollar amount to integer cents.
 *
 * The conversion uses `toFixed(2)`, so a value that is not a two-decimal
 * money amount can round. `1.005` becomes 100 cents in JavaScript.
 *
 * @param dollars - Provider amount in dollars.
 * @returns Integer cents, half away from zero at the second decimal via `toFixed`.
 * @throws If `dollars` is not a finite number or the cent value is not a safe integer.
 * Side effects: none.
 */
export function dollarsToCents(dollars: number): Cents {
  if (typeof dollars !== "number" || !Number.isFinite(dollars)) {
    throw new Error("Dollar amount must be a finite number.");
  }
  const negative = dollars < 0;
  const [whole = "0", frac = "00"] = Math.abs(dollars).toFixed(2).split(".");
  const cents = Number(whole) * 100 + Number(frac);
  if (!Number.isSafeInteger(cents)) {
    throw new Error("Dollar amount is outside safe integer cents.");
  }
  return (negative ? -cents : cents) as Cents;
}

/**
 * Converts integer cents to a Nessie dollar number with two decimal places.
 *
 * @param amountCents - Integer cents. Negative values stay negative.
 * @returns A number such as `18` for 1800 cents. The JSON form may drop a trailing zero.
 * @throws If `amountCents` is not a safe integer.
 * Side effects: none.
 */
export function centsToDollars(amountCents: number): number {
  if (!Number.isSafeInteger(amountCents)) {
    throw new Error("Cent amount must be a safe integer.");
  }
  const negative = amountCents < 0;
  const absolute = Math.abs(amountCents);
  const whole = Math.trunc(absolute / 100);
  const fraction = absolute % 100;
  const value = Number(`${whole}.${fraction.toString().padStart(2, "0")}`);
  return negative ? -value : value;
}
