/**
 * @module
 * Claude adapter factory. Agent D implements the Anthropic Messages call.
 * The stub throws. It does not return a canned explanation.
 */
import type { ClaudeAdapter } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @returns An adapter that can explain and cannot execute.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function createClaudeAdapter(): ClaudeAdapter {
  return notImplemented("lib/agents/claude.ts");
}
