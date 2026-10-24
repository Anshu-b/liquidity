/**
 * @module
 * Optional market-price adapter. Demo marks stay in the persona seed with
 * origin `scenario`. This stub does not emit a price.
 */
import type { MarketPricesAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns The price adapter.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createMarketPricesAdapter(): MarketPricesAdapter {
  return notImplemented("lib/providers/marketPrices.ts");
}
