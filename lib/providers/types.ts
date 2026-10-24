/**
 * @module
 * Re-exports provider types. New payload fields belong in `lib/contracts`, not here,
 * so the UI and the adapters cannot diverge.
 */
export type {
  CrsAdapter,
  CrsCreditSnapshot,
  FhfaAdapter,
  FhfaIndexPoint,
  MarketPrice,
  MarketPricesAdapter,
  NessieAccountSnapshot,
  NessieAdapter,
  NessieTransferRequest,
  NessieTransferResult,
  ProviderAdapter,
  ProviderCapabilities,
  ProviderHealth,
} from "@/lib/contracts";
