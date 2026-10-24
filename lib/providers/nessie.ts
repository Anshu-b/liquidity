/**
 * @module
 * Nessie sandbox adapter. Agent D implements real HTTP calls against the
 * documented base URL. The stub throws and never returns a fake balance.
 */
import type { NessieAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns The sandbox adapter.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createNessieAdapter(): NessieAdapter {
  return notImplemented("lib/providers/nessie.ts");
}
