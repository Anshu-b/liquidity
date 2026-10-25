/**
 * @module
 * Provider adapters. Import factories from here.
 * Claude's factory is also exported from `@/lib/agents` for the path in the plan.
 */
export { createProviderRegistry } from "@/lib/providers/registry";
export type { ProviderRegistry } from "@/lib/providers/registry";
export { createNessieAdapter } from "@/lib/providers/nessie/adapter";
export type { LiquidityNessieAdapter, NessieActivity } from "@/lib/providers/nessie/adapter";
export type { NessieAccountBinding } from "@/lib/providers/nessie/map";
export { createCreaoAdapter } from "@/lib/providers/creao/adapter";
export {
  createCrsAdapter,
  createFhfaAdapter,
  createMarketPricesAdapter,
} from "@/lib/providers/unavailable";
export { createAlpacaMarketAdapter } from "@/lib/providers/alpaca";
export type { AlpacaMarketAdapter, AlpacaMarketResult, AlpacaSeries } from "@/lib/providers/alpaca";
export { selectProviderMode, readCredential } from "@/lib/providers/mode";
export type { ProviderMode } from "@/lib/providers/mode";
export { redactSecrets } from "@/lib/providers/redact";
