/**
 * @module
 * Fixed-point quantities for tax lots and crypto units.
 *
 * Eight decimal places match the seeded BTC quantity `0.20000000`. Arithmetic
 * stays in integers so a partial sale does not depend on binary float dust.
 */
import { FinanceError } from "@/lib/finance/errors";
import { roundDiv } from "@/lib/finance/money";

/** 10^8. One unit is 100,000,000 ticks. */
export const QUANTITY_SCALE = 100_000_000n;

const QUANTITY_PATTERN = /^(0|[1-9]\d*)(\.\d+)?$/;

/**
 * @param quantity - Non-negative decimal string from a lot or a sale.
 * @returns Integer ticks at 8 decimal places.
 * @throws FinanceError `bad_quantity` when the string is not a decimal or has more than 8 places.
 * Side effects: none.
 */
export function parseQuantity(quantity: string): bigint {
  if (!QUANTITY_PATTERN.test(quantity)) {
    throw new FinanceError(
      "bad_quantity",
      `Quantity must be a non-negative decimal. Received ${quantity}.`,
    );
  }
  const [whole, fraction = ""] = quantity.split(".");
  if (fraction.length > 8) {
    throw new FinanceError(
      "quantity_scale",
      `Quantity ${quantity} has more than 8 decimal places.`,
    );
  }
  return BigInt(whole ?? "0") * QUANTITY_SCALE + BigInt(fraction.padEnd(8, "0"));
}

/**
 * @param ticks - Non-negative quantity ticks.
 * @returns A decimal string without trailing zeros. Whole units have no decimal point.
 * @throws FinanceError `bad_quantity` when `ticks` is negative.
 * Side effects: none.
 */
export function formatQuantity(ticks: bigint): string {
  if (ticks < 0n) {
    throw new FinanceError("bad_quantity", "A sale quantity cannot be negative.");
  }
  const whole = ticks / QUANTITY_SCALE;
  const fraction = (ticks % QUANTITY_SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction.length > 0 ? `${whole.toString()}.${fraction}` : whole.toString();
}

/**
 * @param left - Quantity ticks.
 * @param right - Quantity ticks.
 * @returns True when `left` is strictly greater than `right`.
 * Side effects: none.
 */
export function quantityGreater(left: bigint, right: bigint): boolean {
  return left > right;
}

/**
 * Proceeds in cents for a quantity at an integer unit price.
 *
 * @param ticks - Quantity ticks.
 * @param unitPriceCents - Fiat cents for one whole unit.
 * @returns Proceeds rounded half away from zero.
 * Side effects: none.
 */
export function proceedsForQuantity(ticks: bigint, unitPriceCents: number): number {
  if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new FinanceError(
      "bad_price",
      "Unit price must be a non-negative integer number of cents.",
    );
  }
  return Number(roundDiv(ticks * BigInt(unitPriceCents), QUANTITY_SCALE));
}
