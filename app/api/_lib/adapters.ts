/**
 * @module
 * Process-wide adapter instances.
 *
 * CREAO may cache a run on the instance. A fresh process does not need that
 * cache: the stored external id is passed into `getRecovery`. These imports
 * stay on the server. Client components do not load this file.
 */
import { createClaudeAdapter } from "@/lib/agents";
import { createCreaoAdapter, createNessieAdapter } from "@/lib/providers";
import { createCrsAdapter, createFhfaAdapter, createMarketPricesAdapter } from "@/lib/providers";
import type {
  ClaudeAdapter,
  CreaoAdapter,
  CrsAdapter,
  FhfaAdapter,
  MarketPricesAdapter,
} from "@/lib/contracts";
import type { LiquidityNessieAdapter } from "@/lib/providers";

const KEY = "__liquidityAdapters";

interface AdapterSet {
  claude: ClaudeAdapter;
  creao: CreaoAdapter;
  nessie: LiquidityNessieAdapter;
  crs: CrsAdapter;
  market: MarketPricesAdapter;
  fhfa: FhfaAdapter;
}

/**
 * Returns the adapters for this process.
 *
 * @returns Claude, CREAO, Nessie, and the three cut adapters.
 * Side effects: constructs each adapter once. No network until a method runs.
 */
export function getAdapters(): AdapterSet {
  const holder = globalThis as unknown as Record<string, AdapterSet | undefined>;
  const existing = holder[KEY];
  if (existing) return existing;
  const created: AdapterSet = {
    claude: createClaudeAdapter(),
    creao: createCreaoAdapter(),
    nessie: createNessieAdapter(),
    crs: createCrsAdapter(),
    market: createMarketPricesAdapter(),
    fhfa: createFhfaAdapter(),
  };
  holder[KEY] = created;
  return created;
}
