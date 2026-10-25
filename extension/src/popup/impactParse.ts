/**
 * Reads a purchase-impact body.
 * The current contract is accepted as-is. Extra fields from a later dashboard
 * adapter are kept when they match a known shape and ignored otherwise, so an
 * additive response does not become an error.
 */
import {
  strategyComparisonSchema,
  type StrategyComparison,
} from "../../../lib/contracts/explainability";
import {
  purchaseImpactResultSchema,
  type PurchaseImpactResult,
} from "../../../lib/contracts/extension";
import {
  fundingAnalysisSchema,
  type FundingAnalysis,
} from "../../../lib/contracts/fundingAnalysis";

/** Optional blocks a later purchase-impact body may add beside the current fields. */
export interface ImpactExtras {
  /** Ranked funding comparison, when the body includes one that parses. */
  strategyComparison: StrategyComparison | null;
  /** Plain recommendation sentence from the server, before the popup filters it. */
  recommendation: string | null;
  /**
   * Decision payload from the funding-analysis adapter.
   * Null when the current purchase-impact body does not include one.
   */
  fundingAnalysis: FundingAnalysis | null;
}

/** No adapter fields. The current purchase-impact body uses this. */
export const EMPTY_EXTRAS: ImpactExtras = {
  strategyComparison: null,
  recommendation: null,
  fundingAnalysis: null,
};

const RESULT_KEYS = [
  "requestId",
  "workspaceVersion",
  "scenarioHash",
  "asOfDate",
  "purchase",
  "affordability",
  "assumptions",
  "immediate",
  "paymentTiming",
  "existingObligations",
  "incrementalFundingNeededCents",
  "firstPotentialShortfallOn",
  "baselineForecast",
  "withPurchaseForecast",
  "optimizedForecast",
  "candidateSummaries",
  "rejectionReasons",
  "warningCodes",
  "safeToSpend",
] as const;

/**
 * Parses the current purchase-impact body and any recognized adapter fields.
 *
 * @param payload - JSON from `POST /api/purchase-impact`. Unknown keys are not required.
 * @returns The contract result plus extras. `strategyComparison` is null when that block is absent or invalid.
 * @throws Never. A body that is missing the current fields returns null. The caller shows an error and does not invent a forecast.
 * Side effects: none.
 */
export function parsePurchaseImpact(
  payload: unknown,
): { result: PurchaseImpactResult; extras: ImpactExtras } | null {
  const direct = purchaseImpactResultSchema.safeParse(payload);
  const result = direct.success ? direct.data : parseKnownFields(payload);
  if (!result || !payload || typeof payload !== "object")
    return result ? { result, extras: EMPTY_EXTRAS } : null;
  return { result, extras: readExtras(payload) };
}

function parseKnownFields(payload: unknown): PurchaseImpactResult | null {
  if (!payload || typeof payload !== "object") return null;
  const source = payload as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const key of RESULT_KEYS) {
    if (key in source) picked[key] = source[key];
  }
  const parsed = purchaseImpactResultSchema.safeParse(picked);
  return parsed.success ? parsed.data : null;
}

function readExtras(payload: object): ImpactExtras {
  const record = payload as Record<string, unknown>;
  const analysis = asRecord(record.analysis);
  const comparison = strategyComparisonSchema.safeParse(
    record.strategyComparison ?? analysis?.strategyComparison ?? analysis?.comparison,
  );
  const funding = fundingAnalysisSchema.safeParse(
    record.fundingAnalysis ?? analysis?.fundingAnalysis,
  );
  const recommendation = firstString(record.recommendation, analysis?.recommendation);
  return {
    strategyComparison: comparison.success ? comparison.data : null,
    recommendation,
    fundingAnalysis: funding.success ? funding.data : null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}
