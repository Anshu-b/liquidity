/**
 * @module
 * Deterministic explanation facts.
 *
 * These strings are produced from plan fields. They are not a language-model
 * completion. Claude may quote them later; it does not author the numbers.
 * Agent A implements this file.
 */
import type { FundingDecision } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @param _decision - A decision the optimizer already computed.
 * @returns Short factual sentences. Each sentence must be traceable to a field on the decision.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function explanationFacts(_decision: FundingDecision): string[] {
  return notImplemented("lib/finance/explain.ts");
}
