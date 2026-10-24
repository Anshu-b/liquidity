/**
 * @module
 * One registry that builds every adapter from the same environment.
 */
import { createClaudeAdapter } from "@/lib/agents/explainer/adapter";
import type { ClaudeAdapter } from "@/lib/contracts";
import { createCreaoAdapter } from "@/lib/providers/creao/adapter";
import type { CreaoAdapter } from "@/lib/contracts";
import { createNessieAdapter } from "@/lib/providers/nessie/adapter";
import type { LiquidityNessieAdapter } from "@/lib/providers/nessie/adapter";
import type { AdapterOptions } from "@/lib/providers/options";
import {
  createCrsAdapter,
  createFhfaAdapter,
  createMarketPricesAdapter,
} from "@/lib/providers/unavailable";
import type { CrsAdapter, FhfaAdapter, MarketPricesAdapter } from "@/lib/contracts";

/** Every adapter Agent E wires into route handlers. */
export interface ProviderRegistry {
  claude: ClaudeAdapter;
  creao: CreaoAdapter;
  nessie: LiquidityNessieAdapter;
  crs: CrsAdapter;
  market: MarketPricesAdapter;
  fhfa: FhfaAdapter;
}

/**
 * Builds Claude, CREAO, Nessie, and the three cut adapters.
 *
 * @param options - Environment and fetch shared by the live adapters.
 * @returns A registry. Cut adapters never call the network.
 * Side effects: none until a method on a registry member is called.
 */
export function createProviderRegistry(options: AdapterOptions = {}): ProviderRegistry {
  return {
    claude: createClaudeAdapter(options),
    creao: createCreaoAdapter(options),
    nessie: createNessieAdapter(options),
    crs: createCrsAdapter(),
    market: createMarketPricesAdapter(),
    fhfa: createFhfaAdapter(),
  };
}
