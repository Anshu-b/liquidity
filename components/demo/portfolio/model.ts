/**
 * @module
 * Screen types for the portfolio panel.
 *
 * These match the JSON from `POST /api/portfolio`. The panel does not import
 * the finance engine. Cents are integers. Rates are decimals.
 */
import type { TaxSummaryModel } from "@/components/demo/portfolio/TaxSummary";

/** Classes the allocation chart can draw. */
export type PortfolioAssetClass = "cash" | "stock" | "etf" | "bond" | "crypto";

/** One open lot, already marked by the engine. */
export interface PortfolioLotModel {
  lotId: string;
  acquiredOn: string;
  quantity: string;
  marketValueCents: number;
  costBasisCents: number;
  unrealizedGainCents: number;
  holdingPeriod: "short_term" | "long_term";
}

/** How the engine says a holding may be used. */
export type PortfolioPolicyLabel = "never_sell" | "restricted" | "sellable";

/** One holding or cash balance. */
export interface PortfolioHoldingModel {
  id: string;
  symbol: string;
  assetClass: PortfolioAssetClass;
  marketValueCents: number;
  costBasisCents: number;
  unrealizedGainCents: number;
  shortTermMarketValueCents: number;
  longTermMarketValueCents: number;
  /** Share of the book, in basis points. 10,000 is the whole book. */
  concentrationBps: number;
  policy: PortfolioPolicyLabel;
  policyWhy: string;
  valuationMethod: string;
  valuationDate: string;
  valuationProvenance: "seed" | "live_alpaca";
  lots: PortfolioLotModel[];
}

/** One class slice. `weightBps` sums to 10,000 when the book is positive. */
export interface PortfolioClassModel {
  assetClass: PortfolioAssetClass;
  marketValueCents: number;
  weightBps: number;
}

/** A lot close to the long-term date. The sentence is the engine's. */
export interface PortfolioInsightModel {
  lotId: string;
  sentence: string;
}

/** The investable book. Property equity is omitted. */
export interface PortfolioBreakdownModel {
  asOfDate: string;
  totalMarketValueCents: number;
  classes: PortfolioClassModel[];
  holdings: PortfolioHoldingModel[];
  hhi: number | null;
  federalLongTermRate: number;
  federalShortTermRate: number;
  longTermHoldingDays: number;
  disclaimer: string;
  nearLongTerm: PortfolioInsightModel[];
  salesAllowed: boolean;
  propertyOmitted: boolean;
}

/** One funding candidate's sale tax. `tax` is null when the plan does not sell. */
export interface SaleStrategyModel {
  planId: string;
  estimatedCostCents: number | null;
  taxDragCents: number | null;
  tax: TaxSummaryModel | null;
}

/** Body of a successful portfolio response. */
export interface PortfolioResponseModel {
  personaId: string;
  displayName: string;
  optimizerFundsNetOfTax: boolean;
  saleComparisonFundsNetOfTax: boolean;
  breakdown: PortfolioBreakdownModel;
  saleStrategies: SaleStrategyModel[];
}
