/**
 * @module
 * Property valuation.
 *
 * `scenario_assumption` returns the labeled estimate unchanged.
 * `fhfa_ratio` computes `purchasePrice × latestIndex / purchaseIndex` only when
 * both index points were sourced. The result is a regional price change, not
 * an appraisal, and it is not borrowable cash.
 */
import type { Cents, Property } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";
import { roundDiv } from "@/lib/finance/money";

/** A value the UI can show with its method still attached. */
export interface Valuation {
  estimatedValueCents: Cents | null;
  /** `estimatedValue − mortgage` when both exist. Wealth, not spendable cash. */
  equityCents: Cents | null;
  method: Property["valuationMethod"];
  caution: string;
}

const NOT_BORROWABLE = "This figure is not borrowable cash and it is not a property appraisal.";

/**
 * @param index - Finite positive index point.
 * @returns Index scaled to parts per million.
 * Side effects: none.
 */
function indexMicro(index: number): bigint {
  if (!Number.isFinite(index) || index <= 0) {
    throw new FinanceError("bad_index", "An FHFA index point must be a positive finite number.");
  }
  return BigInt(Math.round(index * 1_000_000));
}

/**
 * Values one property without treating equity as liquidity.
 *
 * @param property - Property row, including its valuation method and provenance.
 * @returns The estimate, equity, and a caution string. Null value means the method cannot be applied honestly.
 * Side effects: none.
 */
export function estimatePropertyValue(property: Property): Valuation {
  if (property.valuationMethod === "fhfa_ratio") {
    if (
      property.hpiOriginal === undefined ||
      property.hpiLatest === undefined ||
      property.indexSeriesId === undefined
    ) {
      return {
        estimatedValueCents: null,
        equityCents: null,
        method: property.valuationMethod,
        caution: `FHFA ratio cannot be applied to ${property.id}: both sourced index points and a series id are required. ${NOT_BORROWABLE}`,
      };
    }
    const estimated = Number(
      roundDiv(
        BigInt(property.purchasePriceCents) * indexMicro(property.hpiLatest),
        indexMicro(property.hpiOriginal),
      ),
    );
    return {
      estimatedValueCents: cents(estimated),
      equityCents: cents(estimated - property.outstandingMortgageCents),
      method: property.valuationMethod,
      caution: `Regional price change from series ${property.indexSeriesId}, not an appraisal of this house. ${NOT_BORROWABLE}`,
    };
  }

  if (property.estimatedValueCents === undefined) {
    const label =
      property.valuationMethod === "manual"
        ? "No manual market value was entered."
        : "No scenario estimate was entered. The purchase price was not substituted.";
    return {
      estimatedValueCents: null,
      equityCents: null,
      method: property.valuationMethod,
      caution: `${label} ${NOT_BORROWABLE}`,
    };
  }

  const label =
    property.valuationMethod === "manual"
      ? "Manual market value, not an FHFA estimate and not an appraisal."
      : "Scenario assumption, not an FHFA estimate and not an appraisal.";
  return {
    estimatedValueCents: cents(property.estimatedValueCents),
    equityCents: cents(property.estimatedValueCents - property.outstandingMortgageCents),
    method: property.valuationMethod,
    caution: `${label} ${NOT_BORROWABLE}`,
  };
}
