/**
 * @module
 * Specific-lot sale math.
 *
 * Use remaining lot quantity, allocate basis proportionally for a partial sale,
 * and reject a sale larger than the lot. Proceeds are simulated. Nothing here
 * places a broker order.
 */
import type { Cents, TaxLot } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import {
  formatQuantity,
  parseQuantity,
  proceedsForQuantity,
  QUANTITY_SCALE,
} from "@/lib/finance/decimal";
import { FinanceError } from "@/lib/finance/errors";
import { roundDiv } from "@/lib/finance/money";

/** Result of selling part or all of one lot. All monetary fields are cents. */
export interface LotSale {
  lotId: string;
  quantitySold: string;
  proceedsCents: Cents;
  basisAllocatedCents: Cents;
  estimatedGainCents: Cents;
}

/**
 * Sells `quantity` of one lot at a fiat unit price.
 * Basis is `remainingCostBasis × quantity / lotQuantity`, rounded half away
 * from zero. Selling the entire lot returns the entire remaining basis, so a
 * full sale does not invent a gain or a loss from rounding.
 * Gain is proceeds minus allocated basis and may be negative. Negative gain is
 * not tax owed and is not a cash refund.
 *
 * @param lot - Lot to sell from.
 * @param quantity - Decimal quantity string. Must not exceed the lot.
 * @param unitPriceCents - Fiat mark for one whole unit, in cents.
 * @returns Proceeds, allocated basis, and estimated gain before the tax rate.
 * @throws FinanceError `insufficient_lot` when the quantity is larger than the lot. The sale is not clamped.
 * @throws FinanceError `bad_quantity` when the lot quantity is zero.
 * Side effects: none.
 */
export function planSpecificLotSale(lot: TaxLot, quantity: string, unitPriceCents: Cents): LotSale {
  const wanted = parseQuantity(quantity);
  const have = parseQuantity(lot.quantity);
  if (have <= 0n) {
    throw new FinanceError("bad_quantity", `Lot ${lot.id} has no units left to sell.`);
  }
  if (wanted > have) {
    throw new FinanceError(
      "insufficient_lot",
      `Lot ${lot.id} has ${lot.quantity} units and cannot sell ${quantity}.`,
    );
  }
  const proceeds = proceedsForQuantity(wanted, unitPriceCents);
  const basis = Number(roundDiv(BigInt(lot.remainingCostBasisCents) * wanted, have));
  return {
    lotId: lot.id,
    quantitySold: formatQuantity(wanted),
    proceedsCents: cents(proceeds),
    basisAllocatedCents: cents(basis),
    estimatedGainCents: cents(proceeds - basis),
  };
}

/**
 * Largest quantity whose proceeds do not exceed `targetProceedsCents`, and do
 * not exceed the lot. Used so a funding gap can be filled in cents and the
 * sale still goes through `planSpecificLotSale`.
 *
 * @param unitPriceCents - Fiat cents for one whole unit. Must be positive.
 * @param targetProceedsCents - Desired proceeds. The result will not exceed this.
 * @param maxQuantity - Decimal quantity still in the lot.
 * @returns A quantity string. `"0"` when the price or the lot cannot raise a cent.
 * @throws FinanceError `bad_price` when the unit price is not a positive integer.
 * Side effects: none.
 */
export function quantityForProceeds(
  unitPriceCents: number,
  targetProceedsCents: number,
  maxQuantity: string,
): string {
  if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents <= 0) {
    throw new FinanceError("bad_price", "Unit price must be a positive integer number of cents.");
  }
  if (!Number.isSafeInteger(targetProceedsCents) || targetProceedsCents <= 0) {
    return "0";
  }
  const maxTicks = parseQuantity(maxQuantity);
  let low = 0n;
  let high = maxTicks;
  while (low < high) {
    const mid = (low + high + 1n) / 2n;
    const proceeds = proceedsForQuantity(mid, unitPriceCents);
    if (proceeds <= targetProceedsCents) {
      low = mid;
    } else {
      high = mid - 1n;
    }
  }
  if (low <= 0n || low > QUANTITY_SCALE * 1_000_000_000n) {
    return low <= 0n ? "0" : formatQuantity(low);
  }
  return formatQuantity(low);
}
