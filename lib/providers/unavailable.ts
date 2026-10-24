/**
 * @module
 * CRS, market prices, and FHFA are cut in this build.
 * The factories return adapters that report `not_configured` and throw on use.
 * They do not invent a score, a quote, or an index.
 */
import type {
  CrsAdapter,
  FhfaAdapter,
  MarketPricesAdapter,
  ProviderCapabilities,
  ProviderHealth,
  ProviderName,
} from "@/lib/contracts";
import { ProviderCutError } from "@/lib/providers/errors";

/**
 * @param name - Cut provider.
 * @param purpose - Sentence shown on the status row.
 * @param operation - Operation name that throws.
 * @returns Health, capabilities, and a throwing operation.
 * Side effects: none until the operation is called.
 */
function cutAdapter(name: ProviderName, purpose: string, operation: string) {
  const health: ProviderHealth = {
    name,
    status: "not_configured",
    purpose,
    liveCallVerified: false,
    provenance: "fixture",
    fallbackReason: "This provider is cut. No fixture value is returned.",
  };
  const capabilities: ProviderCapabilities = {
    provider: name,
    operations: [operation],
    enabled: false,
  };
  return {
    health,
    capabilities,
    refuse(): never {
      throw new ProviderCutError(
        name,
        `${name} is not configured. Liquidity does not invent a ${operation} result.`,
      );
    },
  };
}

/**
 * @returns A CRS adapter that refuses to read a report.
 * Side effects: none until `readAuthorizedTestReport` is called.
 */
export function createCrsAdapter(): CrsAdapter {
  const cut = cutAdapter(
    "crs",
    "Not configured. No test credit report is read and no score is invented.",
    "readAuthorizedTestReport",
  );
  return {
    healthCheck: async () => cut.health,
    getCapabilities: () => cut.capabilities,
    readAuthorizedTestReport: async () => cut.refuse(),
  };
}

/**
 * @returns A price adapter that refuses to quote.
 * Side effects: none until `getPrices` is called.
 */
export function createMarketPricesAdapter(): MarketPricesAdapter {
  const cut = cutAdapter(
    "market",
    "Not configured. Scenario marks stay in the persona seed.",
    "getPrices",
  );
  return {
    healthCheck: async () => cut.health,
    getCapabilities: () => cut.capabilities,
    getPrices: async () => cut.refuse(),
  };
}

/**
 * @returns An index adapter that refuses to fetch a series.
 * Side effects: none until `getSeries` is called.
 */
export function createFhfaAdapter(): FhfaAdapter {
  const cut = cutAdapter("fhfa", "Not configured. No house-price index is fetched.", "getSeries");
  return {
    healthCheck: async () => cut.health,
    getCapabilities: () => cut.capabilities,
    getSeries: async () => cut.refuse(),
  };
}
