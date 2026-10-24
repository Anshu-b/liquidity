/**
 * @module
 * Optional house-price index adapter. No index file is shipped. The Jordan
 * property is a scenario assumption. This stub does not invent an index.
 */
import type { FhfaAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns The index adapter.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createFhfaAdapter(): FhfaAdapter {
  return notImplemented("lib/providers/fhfa.ts");
}
