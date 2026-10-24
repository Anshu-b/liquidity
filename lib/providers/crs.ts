/**
 * @module
 * Optional CRS test-report adapter. Agent D implements it only with an
 * authorized test identity. The stub throws. It does not invent a credit score.
 */
import type { CrsAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns The CRS adapter.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createCrsAdapter(): CrsAdapter {
  return notImplemented("lib/providers/crs.ts");
}
