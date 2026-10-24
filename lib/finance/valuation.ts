/**
 * @module
 * Property valuation.
 *
 * `scenario_assumption` returns the labeled estimate unchanged.
 * `fhfa_ratio` computes `purchasePrice * latestIndex / purchaseIndex` only when
 * both index points were sourced. The result is a regional price change, not
 * an appraisal, and it is not borrowable cash. Agent A implements this file.
 */
import type { Cents, Property } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** A value the UI can show with its method still attached. */
export interface Valuation {
  estimatedValueCents: Cents | null;
  method: Property["valuationMethod"];
  caution: string;
}

/**
 * @param _property - Property row, including its valuation method and provenance.
 * @returns The estimate and a caution string. Null value means the method cannot be applied honestly.
 * @throws Always, until Agent A replaces this stub.
 * Side effects: none.
 */
export function estimatePropertyValue(_property: Property): Valuation {
  return notImplemented("lib/finance/valuation.ts");
}
