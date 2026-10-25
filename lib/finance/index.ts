/**
 * @module
 * Public entry to the pure finance engine.
 *
 * Callers pass contract types in and receive contract types out. Money is
 * integer cents. The same snapshot always produces the same plan. Import this
 * module from tests and from server handlers, not from the browser UI.
 */
export { FinanceError } from "@/lib/finance/errors";
export { DEFAULT_COST_ASSUMPTIONS, ASSUMPTION_IDS } from "@/lib/finance/assumptions";
export type { CostAssumptions } from "@/lib/finance/assumptions";
export {
  allocateCents,
  applyRatio,
  applyRatioFloor,
  forgoneYieldCents,
  roundDiv,
  roundHalfAwayFromZero,
  simpleInterestCents,
} from "@/lib/finance/money";
export {
  addBusinessDays,
  addCalendarDays,
  businessDaysBefore,
  calendarDaysBetween,
  eachDateInclusive,
  isBusinessDay,
  nextBusinessDayOnOrAfter,
  previousBusinessDay,
} from "@/lib/finance/dates";
export { projectDailyBalances } from "@/lib/finance/project";
export { evaluateScenarioImpact } from "@/lib/finance/scenarioImpact";
export type { ScenarioSnapshot } from "@/lib/finance/scenarioImpact";
export { toPurchaseImpactResult } from "@/lib/finance/purchaseImpact";
export { analyzeFunding, buildFundingAnalysis } from "@/lib/finance/fundingAnalysis";
export type {
  BuildFundingAnalysisInput,
  FundingAnalysisOverrides,
  FundingAnalysisReport,
} from "@/lib/finance/fundingAnalysis";
export type { ProjectionInput } from "@/lib/finance/project";
export { evaluateFeasibility } from "@/lib/finance/feasibility";
export type { FeasibilityResult } from "@/lib/finance/feasibility";
export { enumerateFundingSources } from "@/lib/finance/strategies";
export type { FundingSource, FundingSourceSet } from "@/lib/finance/strategies";
export { optimizeFunding } from "@/lib/finance/optimizer";
export type { OptimizeInput } from "@/lib/finance/optimizer";
export { estimateCashCost } from "@/lib/finance/costs";
export type { CostBreakdown, CostContext } from "@/lib/finance/costs";
export { planSpecificLotSale, quantityForProceeds } from "@/lib/finance/taxLots";
export type { LotSale } from "@/lib/finance/taxLots";
export {
  ILLUSTRATIVE_TAX_DISCLAIMER,
  NEAR_LONG_TERM_WINDOW_DAYS,
  buildPortfolioBreakdown,
  isLongTermHolding,
  nearLongTermInsights,
  describeSaleMath,
  summarizeFundingPlanSales,
  summarizeIllustrativeTax,
  summarizeModeledSale,
  turnsLongTermOn,
} from "@/lib/finance/portfolioTax";
export type {
  IllustrativeSaleLot,
  IllustrativeTaxSummary,
  NearLongTermInsight,
  OpenLotMark,
  PortfolioAssetClass,
  PortfolioBreakdown,
  PortfolioBreakdownInput,
  PortfolioClassSlice,
  PortfolioHoldingView,
  PortfolioLotView,
  PortfolioPolicyLabel,
  ValuationProvenance,
} from "@/lib/finance/portfolioTax";
export {
  ANNUALIZATION_CRYPTO,
  ANNUALIZATION_EQUITY,
  MIN_LOG_RETURNS,
  annualizationFactor,
  annualizedVolatilityFromCloses,
  portfolioAnnualizedVolatility,
} from "@/lib/finance/marketMetrics";
export type {
  AssetVolatility,
  CloseSeries,
  PortfolioVolatility,
} from "@/lib/finance/marketMetrics";
export { herfindahlIndex } from "@/lib/finance/portfolioRisk";
export type { Concentration, MarkedWeight } from "@/lib/finance/portfolioRisk";
export {
  LONG_TERM_HOLDING_DAYS,
  MAX_LIQUIDATION_CANDIDATES,
  applyDailyCloseHistory,
  rankLiquidationCandidates,
} from "@/lib/finance/liquidation";
export type {
  DailyCloseHistory,
  LiquidationCandidate,
  LiquidationCollateralCheck,
  LiquidationCollateralLine,
  LiquidationHoldingSummary,
  LiquidationMarketObservation,
  LiquidationObjective,
  LiquidationPledge,
  LiquidationRanking,
  LiquidationSaleLeg,
  LiquidationScoreComponents,
  RankLiquidationInput,
} from "@/lib/finance/liquidation";
export { quoteExistingDraw } from "@/lib/finance/borrow";
export type { BorrowQuote, CollateralPosition } from "@/lib/finance/borrow";
export { estimatePropertyValue } from "@/lib/finance/valuation";
export type { Valuation } from "@/lib/finance/valuation";
export { explanationFacts } from "@/lib/finance/explain";
export type { ExplanationContext } from "@/lib/finance/explain";
export { PLAN_LIFECYCLES, derivePlanStatus } from "@/lib/finance/planStatus";
export type { DerivedPlanStatus, PlanLifecycle, PlanStatusInput } from "@/lib/finance/planStatus";
export {
  compareStrategyCandidates,
  explainBlockedSales,
  explainLiquidationRanking,
} from "@/lib/finance/strategyComparison";
export { buildBaseline } from "@/lib/finance/baselines";
export { assessSafeToSpend } from "@/lib/finance/safeSpend";
export type { SafeToSpendAssessment } from "@/lib/finance/safeSpend";
export { assertProjectable } from "@/lib/finance/snapshot";
export {
  applyHoldingCaps,
  ASSET_RULE_PRECEDENCE,
  canonicalInstrumentKey,
  getEffectiveAssetRestrictions,
  saleLegsFromActions,
  validateSaleLegs,
} from "@/lib/finance/assetPolicyRules";
export type {
  AssetRestrictionSnapshot,
  CappableLot,
  SaleLegInput,
  SaleLegValidation,
  SaleLegViolation,
  SaleLegWarning,
} from "@/lib/finance/assetPolicyRules";
