/**
 * @module
 * Public entry to the pure finance engine.
 *
 * Every export currently throws. Agent A replaces the implementations without
 * moving these types into another package. Callers pass contract types in and
 * receive contract types out.
 */
export { allocateCents, simpleInterestCents } from "@/lib/finance/money";
export { addBusinessDays, businessDaysBefore, isBusinessDay } from "@/lib/finance/dates";
export { projectDailyBalances } from "@/lib/finance/project";
export type { ProjectionInput } from "@/lib/finance/project";
export { evaluateFeasibility } from "@/lib/finance/feasibility";
export type { FeasibilityResult } from "@/lib/finance/feasibility";
export { enumerateFundingSources } from "@/lib/finance/strategies";
export type { FundingSource, FundingSourceSet } from "@/lib/finance/strategies";
export { optimizeFunding } from "@/lib/finance/optimizer";
export type { OptimizeInput } from "@/lib/finance/optimizer";
export { estimateCashCost } from "@/lib/finance/costs";
export type { CostBreakdown } from "@/lib/finance/costs";
export { planSpecificLotSale } from "@/lib/finance/taxLots";
export type { LotSale } from "@/lib/finance/taxLots";
export { quoteExistingDraw } from "@/lib/finance/borrow";
export type { BorrowQuote } from "@/lib/finance/borrow";
export { estimatePropertyValue } from "@/lib/finance/valuation";
export type { Valuation } from "@/lib/finance/valuation";
export { explanationFacts } from "@/lib/finance/explain";
export { buildBaseline } from "@/lib/finance/baselines";
