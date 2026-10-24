/**
 * @module
 * CREAO adapter factory. Agent D implements the verified v2 run API.
 * The stub throws. It does not invent a run id.
 */
import type { CreaoAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns An adapter that starts and polls a recovery run.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createCreaoAdapter(): CreaoAdapter {
  return notImplemented("lib/agents/creao.ts");
}
