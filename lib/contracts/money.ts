/**
 * @module
 * Integer-cent money for every Liquidity balance, obligation, and cost.
 *
 * JavaScript `number` can represent every integer cent we will ever store
 * (values stay far inside `Number.MAX_SAFE_INTEGER`), but a plain `number`
 * cannot stop a caller from passing `19.99` or a dollar amount by mistake.
 * `Cents` is a branded integer. Construct it with `cents()` or `centsSchema`.
 * Rate math and day-count rounding do not live here; Agent A owns those in
 * `lib/finance/money.ts`. This module only brands, adds, subtracts, and formats.
 */
import { z } from "zod";

declare const centsBrand: unique symbol;

/**
 * A signed integer number of United States cents.
 * `$1,519.00` is `151900`, never `1519` and never `1519.00`.
 * Negative values are allowed because ledger legs and shortfalls are signed.
 */
export type Cents = number & { readonly [centsBrand]: "USD cents" };

declare const annualRateBrand: unique symbol;

/**
 * A decimal annual rate. `0.095` means 9.5% per year. `9.5` and `9.5%` are
 * rejected so a percentage-point value cannot enter a cost formula.
 * The inclusive range is `0` through `1` (0% through 100%).
 */
export type AnnualRate = number & { readonly [annualRateBrand]: "decimal annual rate" };

/** The only currency this hackathon prototype commits. */
export const CURRENCY_USD = "USD" as const;

export type CurrencyCode = typeof CURRENCY_USD;

/**
 * A committed monetary amount. `amountCents` is always an integer.
 * Do not store a second floating dollar field beside it.
 */
export interface Money {
  amountCents: Cents;
  currency: CurrencyCode;
}

/**
 * Brands a safe integer as cents.
 *
 * @param value - Integer cents. `151900` means one thousand five hundred nineteen dollars.
 * @returns The same number, branded so later helpers will not accept raw floats.
 * @throws If `value` is not a safe integer.
 */
export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Cents must be a safe integer. Received ${String(value)}.`);
  }
  return value as Cents;
}

/**
 * Brands a decimal annual rate.
 *
 * @param value - Fraction of principal per year. Pass `0.095` for 9.5%, `0.2499` for 24.99%, `0.0375` for 3.75% APY.
 * @returns The branded rate.
 * @throws If the value is not finite or is outside `0..1`, including when a caller passes `9.5` instead of `0.095`.
 */
export function annualRate(value: number): AnnualRate {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(
      `Annual rates are decimals from 0 to 1 (0.095 = 9.5%). Received ${String(value)}.`,
    );
  }
  return value as AnnualRate;
}

/**
 * Builds a USD `Money` value.
 *
 * @param amountCents - Integer cents, branded or not yet branded.
 * @returns Money locked to USD.
 * @throws If the amount is not a safe integer.
 */
export function money(amountCents: number): Money {
  return { amountCents: cents(amountCents), currency: CURRENCY_USD };
}

/**
 * Adds two cent amounts with an overflow check.
 *
 * @param left - First signed cent amount.
 * @param right - Second signed cent amount.
 * @returns The integer sum.
 * @throws If the sum is not a safe integer.
 * Side effects: none.
 */
export function addCents(left: Cents, right: Cents): Cents {
  const sum = left + right;
  if (!Number.isSafeInteger(sum)) {
    throw new Error("Cent addition exceeded Number.MAX_SAFE_INTEGER.");
  }
  return sum as Cents;
}

/**
 * Subtracts `right` from `left`.
 *
 * @param left - Minuend in cents.
 * @param right - Subtrahend in cents.
 * @returns The integer difference. May be negative.
 * @throws If the difference is not a safe integer.
 * Side effects: none.
 */
export function subtractCents(left: Cents, right: Cents): Cents {
  return addCents(left, cents(-right));
}

/**
 * Formats cents for display with a leading `$`, thousands separators, and two
 * fraction digits. The formatter does not use floating point division beyond
 * splitting the integer into dollars and the remainder.
 *
 * @param amount - Integer cents.
 * @returns Examples: `151900` → `$1,519.00`, `-62500` → `-$625.00`.
 */
export function formatUsd(amount: Cents): string {
  const negative = amount < 0;
  const absolute = Math.abs(amount);
  const dollars = Math.trunc(absolute / 100);
  const remainder = absolute % 100;
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `$${grouped}.${remainder.toString().padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/**
 * Zod schema whose output is branded `Cents`.
 * Input is a JSON number. Floats and unsafe integers fail validation.
 */
export const centsSchema = z
  .number()
  .int()
  .refine((value) => Number.isSafeInteger(value), "amount must be a safe integer number of cents")
  .transform((value): Cents => value as Cents);

/**
 * Zod schema whose output is a branded decimal annual rate in `0..1`.
 */
export const annualRateSchema = z
  .number()
  .finite()
  .gte(0)
  .lte(1)
  .transform((value): AnnualRate => value as AnnualRate);

/** Zod schema for the `Money` object used on API boundaries. */
export const moneySchema = z
  .object({
    amountCents: centsSchema,
    currency: z.literal(CURRENCY_USD),
  })
  .strict();
