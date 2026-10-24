/**
 * @module
 * Illustrative rates and settlement lags the seeds do not specify.
 *
 * Every number here is an assumption, not an observed market fact. The engine
 * stamps the matching assumption id onto each plan that uses it. See
 * `lib/finance/README.md` and decision 37 in `docs/DECISIONS.md`.
 */

/**
 * Rates are decimals (`0.15` = 15%), lags are business days, and the repayment
 * comparison uses a 30-day month so 6 months is the 180-day Capital Studio horizon.
 */
export interface CostAssumptions {
  /** Federal long-term capital-gains illustration. Not a tax opinion. */
  longTermCapitalGainsRate: number;
  /** Federal ordinary-income illustration for short-term gains. */
  shortTermCapitalGainsRate: number;
  /**
   * A lot is long-term when the trade date is more than this many calendar
   * days after `acquiredOn`. This is a 365-day approximation of the one-year rule.
   */
  longTermHoldingDays: number;
  /** Savings-to-checking lag in the scenario. One business day unless a live sandbox says otherwise. */
  transferLagBusinessDays: number;
  /** US equity and crypto sale settlement in the scenario. T+1 business day. */
  equitySettlementBusinessDays: number;
  /** Existing credit-line draw settlement in the scenario. One business day. */
  creditDrawLagBusinessDays: number;
  /** Days in one repayment month for the illustrative loan comparison. */
  daysPerRepaymentMonth: number;
  /** Used when the caller does not pass `repaymentMonths`. Jordan's seed comparison is 6. */
  defaultRepaymentMonths: number;
  /**
   * Collateral stress applied to every existing secured line, even when the
   * caller did not click the stress control. `0.25` is 25%.
   */
  comparisonMarketDrop: number;
}

/**
 * Defaults used when `optimizeFunding` is called without an override.
 * Changing a value changes Jordan's displayed cost. Document the change in
 * `docs/DECISIONS.md` in the same commit.
 */
export const DEFAULT_COST_ASSUMPTIONS: CostAssumptions = {
  longTermCapitalGainsRate: 0.15,
  shortTermCapitalGainsRate: 0.22,
  longTermHoldingDays: 365,
  transferLagBusinessDays: 1,
  equitySettlementBusinessDays: 1,
  creditDrawLagBusinessDays: 1,
  daysPerRepaymentMonth: 30,
  defaultRepaymentMonths: 6,
  comparisonMarketDrop: 0.25,
};

/** Stable ids recorded on `FundingPlan.assumptionIds`. */
export const ASSUMPTION_IDS = {
  dayCount365: "day-count-actual-365",
  halfUpRounding: "cent-rounding-half-away-from-zero",
  transferLag: "transfer-lag-1-business-day",
  equitySettlement: "equity-settlement-t-plus-1",
  creditDrawLag: "credit-draw-lag-1-business-day",
  ltcg15: "illustrative-ltcg-15pct",
  stcg22: "illustrative-stcg-22pct",
  savingsYieldPretax: "savings-yield-pretax",
  repayment30DayMonths: "repayment-30-day-months",
  paymentBuffer: "payment-buffer-business-days",
  paymentOnDueDate: "payment-timing-due-date",
  marketDrop25: "market-drop-stress-25pct",
  cryptoNotCollateral: "crypto-not-approved-collateral",
  propertyNotCash: "property-equity-not-spendable",
  noTaxRefund: "capital-loss-does-not-create-a-refund",
  graceNoEarlyInterest: "grace-period-no-invented-card-interest",
} as const;
