/**
 * @module
 * Specific-lot sale math.
 *
 * Use remaining lot quantity, allocate basis proportionally for a partial sale,
 * and reject a sale larger than the lot. Proceeds are simulated. Nothing here
 * places a broker order. Agent A implements this file.
 */
import type { Cents, TaxLot } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** Result of selling part or all of one lot. All monetary fields are cents. */
export interface LotSale {
  lotId: string;
  quantitySold: string;
  proceedsCents: Cents;
  basisAllocatedCents: Cents;
  estimatedGainCents: Cents;
}

/**
 * @param _lot - Lot to sell from.
 * @param _quantity - Decimal quantity string. Must not exceed the lot.
 * @param _unitPriceCents - Fiat mark for one whole unit, in cents.
 * @returns Proceeds, allocated basis, and estimated gain before the tax rate.
 * @throws Always, until Agent A replaces this stub. The implementation must throw on an insufficient quantity rather than clamp it.
 * Side effects: none.
 */
export function planSpecificLotSale(
  _lot: TaxLot,
  _quantity: string,
  _unitPriceCents: Cents,
): LotSale {
  return notImplemented("lib/finance/taxLots.ts");
}
