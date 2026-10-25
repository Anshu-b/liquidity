/**
 * @module
 * Illustrative tax summaries and the portfolio book.
 *
 * Money is integer cents. Rates are decimals from `CostAssumptions`. Dates are
 * `YYYY-MM-DD`. These functions do not read the clock, the network, or a
 * language model. `optimizeFunding` is not called here and its sale sizing is
 * not changed: that planner still credits gross proceeds. See decision 119.
 */
import type {
  AssetPolicy,
  FinancialAccount,
  FundingAction,
  Holding,
  IsoDate,
} from "@/lib/contracts";
import { cents, formatUsd } from "@/lib/contracts";
import { getEffectiveAssetRestrictions } from "@/lib/finance/assetPolicyRules";
import { DEFAULT_COST_ASSUMPTIONS, type CostAssumptions } from "@/lib/finance/assumptions";
import {
  addCalendarDays,
  calendarDaysBetween,
  nextBusinessDayOnOrAfter,
} from "@/lib/finance/dates";
import { formatQuantity, parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import { FinanceError } from "@/lib/finance/errors";
import { allocateCents, applyRatio } from "@/lib/finance/money";
import { herfindahlIndex } from "@/lib/finance/portfolioRisk";
import { listSellableLots } from "@/lib/finance/positions";
import { quantityForProceeds, planSpecificLotSale } from "@/lib/finance/taxLots";
import type { EngineSnapshot } from "@/lib/finance/types";

/** Shown beside every illustrative tax figure. Not a filing position. */
export const ILLUSTRATIVE_TAX_DISCLAIMER = "Illustrative federal estimate, not tax advice.";

/**
 * Calendar days before the long-term date when the engine publishes a wait
 * insight. 90 is a planning window, not a tax statute.
 */
export const NEAR_LONG_TERM_WINDOW_DAYS = 90;

/** One sold lot, already priced by the engine. Cents are integers. */
export interface IllustrativeSaleLot {
  lotId: string;
  symbol: string;
  acquiredOn: IsoDate;
  quantitySold: string;
  grossProceedsCents: number;
  /** Null when basis could not be allocated. Tax is then withheld. */
  basisAllocatedCents: number | null;
  /** Proceeds minus basis. Null when basis is null. May be negative. */
  realizedGainCents: number | null;
  longTerm: boolean | null;
  feesCents: number;
  /**
   * This lot's share of illustrative tax. Null when basis is missing.
   * A loss is 0. With bucket offset, positive lots share the bucket tax.
   */
  estimatedTaxCents: number | null;
  /** Why this lot is in the sale. A sentence from the engine's ordering, not a model. */
  selectionReason: string;
  /** Settlement date when the caller has one. */
  settleOn?: string;
}

/** A lot still held, used only for the wait insight. */
export interface OpenLotMark {
  lotId: string;
  symbol: string;
  acquiredOn: IsoDate;
  quantity: string;
  unitPriceCents: number;
  remainingCostBasisCents: number;
}

/** One lot that is still short-term and turns long-term inside the window. */
export interface NearLongTermInsight {
  lotId: string;
  symbol: string;
  acquiredOn: IsoDate;
  /** First trade date that is long-term: `acquiredOn` plus holding days plus one. */
  turnsLongTermOn: IsoDate;
  /** Calendar days from the trade date to `turnsLongTermOn`. */
  daysRemaining: number;
  /**
   * Illustrative tax on a full sale at the current mark today, minus the tax
   * if that same sale waited until `turnsLongTermOn`. Cents. The mark is not
   * a forecast.
   */
  illustrativeTaxSavingsCents: number;
  /** Engine sentence. Includes the lot, the date, and the dollar savings. */
  sentence: string;
}

/** Bucketed illustrative tax for one simulated sale. */
export interface IllustrativeTaxSummary {
  grossProceedsCents: number;
  basisAllocatedCents: number | null;
  shortTermGainCents: number | null;
  longTermGainCents: number | null;
  shortTermTaxCents: number | null;
  longTermTaxCents: number | null;
  /** Federal illustration plus state when the caller passed one. Null when any lot's basis is missing. */
  estimatedTaxCents: number | null;
  feesCents: number;
  /** Gross minus fees minus illustrative tax. Null when tax is null. */
  afterTaxNetCents: number | null;
  /**
   * True when the quantity was chosen so this net covers a cash need.
   * False when the funding planner credited gross proceeds and taxed them as a cost.
   */
  sizesToAfterTaxNet: boolean;
  lossOffsetWithinBucket: boolean;
  federalLongTermRate: number;
  federalShortTermRate: number;
  stateRate: number;
  longTermHoldingDays: number;
  disclaimer: typeof ILLUSTRATIVE_TAX_DISCLAIMER;
  lots: IllustrativeSaleLot[];
  nearLongTerm: NearLongTermInsight[];
}

/** Asset classes the allocation chart draws. Cash is an account balance, not a holding. */
export type PortfolioAssetClass = "cash" | "stock" | "etf" | "bond" | "crypto";

/** One slice of the book. Weights are integer basis points and sum to 10,000 when the book is positive. */
export interface PortfolioClassSlice {
  assetClass: PortfolioAssetClass;
  marketValueCents: number;
  weightBps: number;
}

/** One lot inside a holding, marked at the unit price. */
export interface PortfolioLotView {
  lotId: string;
  acquiredOn: IsoDate;
  quantity: string;
  marketValueCents: number;
  costBasisCents: number;
  unrealizedGainCents: number;
  holdingPeriod: "short_term" | "long_term";
}

/** How a holding may be sold, after the saved policies and `allowSales`. */
export type PortfolioPolicyLabel = "never_sell" | "restricted" | "sellable";

/** Where the mark came from. Seed is the persona scenario. Live Alpaca is `public_market_data` only. */
export type ValuationProvenance = "seed" | "live_alpaca";

/** One holding or cash balance in the breakdown. */
export interface PortfolioHoldingView {
  id: string;
  symbol: string;
  assetClass: PortfolioAssetClass;
  marketValueCents: number;
  costBasisCents: number;
  unrealizedGainCents: number;
  shortTermMarketValueCents: number;
  longTermMarketValueCents: number;
  /** Share of the investable book, in basis points. */
  concentrationBps: number;
  policy: PortfolioPolicyLabel;
  /** Sentence from the policy result. It does not invent a ticker. */
  policyWhy: string;
  valuationMethod: string;
  valuationDate: string;
  valuationProvenance: ValuationProvenance;
  lots: PortfolioLotView[];
}

/** The persona's investable book. Property equity is omitted on purpose. */
export interface PortfolioBreakdown {
  asOfDate: IsoDate;
  totalMarketValueCents: number;
  classes: PortfolioClassSlice[];
  holdings: PortfolioHoldingView[];
  /** Herfindahl index on positive marks, six decimal places, or null when the book is empty. */
  hhi: number | null;
  federalLongTermRate: number;
  federalShortTermRate: number;
  longTermHoldingDays: number;
  nearLongTermWindowDays: number;
  disclaimer: typeof ILLUSTRATIVE_TAX_DISCLAIMER;
  nearLongTerm: NearLongTermInsight[];
  salesAllowed: boolean;
  /** True when a property row exists and was left out of the allocation. */
  propertyOmitted: boolean;
}

export interface PortfolioBreakdownInput {
  asOfDate: IsoDate;
  accounts: readonly FinancialAccount[];
  holdings: readonly Holding[];
  policies: readonly AssetPolicy[];
  allowSales: boolean;
  /** Count of property rows. Equity is not added to the book. */
  propertyCount: number;
  assumptions?: CostAssumptions;
  /** Window for the wait insight. Defaults to `NEAR_LONG_TERM_WINDOW_DAYS`. */
  nearLongTermWindowDays?: number;
}

/**
 * True when a sale on `tradeDate` is long-term.
 * Long-term means the trade date is more than `holdingDays` calendar days
 * after `acquiredOn`. A sale on day 365 is still short-term.
 *
 * @param acquiredOn - Lot acquisition date.
 * @param tradeDate - Scenario trade date.
 * @param holdingDays - Threshold. The default is `longTermHoldingDays` (365).
 * @returns True when the holding period is long-term.
 * @throws FinanceError `bad_day_count` when a date cannot be read.
 * Side effects: none.
 */
export function isLongTermHolding(
  acquiredOn: IsoDate,
  tradeDate: IsoDate,
  holdingDays: number = DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays,
): boolean {
  return calendarDaysBetween(acquiredOn, tradeDate) > holdingDays;
}

/**
 * First trade date on which the lot is long-term.
 *
 * @param acquiredOn - Lot acquisition date.
 * @param holdingDays - Days that must be exceeded. The default is 365.
 * @returns `acquiredOn` plus `holdingDays` plus one calendar day.
 * @throws FinanceError `bad_day_count` when the offset is not an integer.
 * Side effects: none.
 */
export function turnsLongTermOn(
  acquiredOn: IsoDate,
  holdingDays: number = DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays,
): IsoDate {
  return addCalendarDays(acquiredOn, holdingDays + 1);
}

/**
 * Buckets illustrative federal tax for lots the caller already priced.
 * Losses offset gains only inside the same holding-period bucket, and only
 * when `lossOffsetWithinBucket` is true. A negative bucket contributes $0.
 * Buckets do not offset each other. State tax is added to the federal rate
 * when `stateRate` is not 0. Missing basis makes the tax and the net null.
 *
 * @param lots - Priced sale lots. An empty list returns zeros, not nulls.
 * @param options - Rates and whether the sale was sized to after-tax net.
 * @param openLots - Lots still held, for the wait insight. Omitted means none.
 * @param tradeDate - Date used for the wait insight. Omitted skips that insight.
 * @returns The summary. `estimatedTaxCents` matches `estimateCashCost` when
 *   offset is on, state is 0, and every gain is known.
 * @throws FinanceError `bad_ratio` when a rate is not finite, or `bad_price`
 *   when a cent field is not a safe integer.
 * Side effects: none.
 */
export function summarizeIllustrativeTax(
  lots: readonly IllustrativeSaleLot[],
  options: {
    assumptions?: CostAssumptions;
    stateRate?: number;
    lossOffsetWithinBucket: boolean;
    sizesToAfterTaxNet: boolean;
    nearLongTermWindowDays?: number;
  },
  openLots: readonly OpenLotMark[] = [],
  tradeDate?: IsoDate,
): IllustrativeTaxSummary {
  const assumptions = options.assumptions ?? DEFAULT_COST_ASSUMPTIONS;
  const stateRate = options.stateRate ?? 0;
  assertRate(assumptions.longTermCapitalGainsRate + stateRate, "long-term");
  assertRate(assumptions.shortTermCapitalGainsRate + stateRate, "short-term");
  const longRate = assumptions.longTermCapitalGainsRate + stateRate;
  const shortRate = assumptions.shortTermCapitalGainsRate + stateRate;
  const known = lots.every((lot) => lot.realizedGainCents !== null && lot.longTerm !== null);
  const gross = sumCents(lots.map((lot) => lot.grossProceedsCents));
  const fees = sumCents(lots.map((lot) => lot.feesCents));
  const basis = known ? sumCents(lots.map((lot) => lot.basisAllocatedCents ?? 0)) : null;
  const priced = known
    ? priceBuckets(
        lots.map((lot) => ({
          gainCents: lot.realizedGainCents ?? 0,
          longTerm: lot.longTerm === true,
        })),
        longRate,
        shortRate,
        options.lossOffsetWithinBucket,
      )
    : null;
  const tax = priced ? priced.longTermTaxCents + priced.shortTermTaxCents : null;
  const lotTax = priced ? priced.lotTaxCents : lots.map(() => null);
  return {
    grossProceedsCents: gross,
    basisAllocatedCents: basis,
    shortTermGainCents: priced ? priced.shortTermGainCents : null,
    longTermGainCents: priced ? priced.longTermGainCents : null,
    shortTermTaxCents: priced ? priced.shortTermTaxCents : null,
    longTermTaxCents: priced ? priced.longTermTaxCents : null,
    estimatedTaxCents: tax,
    feesCents: fees,
    afterTaxNetCents: tax === null ? null : gross - fees - tax,
    sizesToAfterTaxNet: options.sizesToAfterTaxNet,
    lossOffsetWithinBucket: options.lossOffsetWithinBucket,
    federalLongTermRate: assumptions.longTermCapitalGainsRate,
    federalShortTermRate: assumptions.shortTermCapitalGainsRate,
    stateRate,
    longTermHoldingDays: assumptions.longTermHoldingDays,
    disclaimer: ILLUSTRATIVE_TAX_DISCLAIMER,
    lots: lots.map((lot, index) => ({
      ...lot,
      estimatedTaxCents: lot.estimatedTaxCents ?? lotTax[index] ?? null,
    })),
    nearLongTerm: tradeDate
      ? nearLongTermInsights(openLots, tradeDate, {
          assumptions,
          stateRate,
          windowDays: options.nearLongTermWindowDays ?? NEAR_LONG_TERM_WINDOW_DAYS,
        })
      : [],
  };
}

/**
 * Lots that turn long-term inside the window, with the tax cut at today's mark.
 * A lot that is already long-term on `tradeDate` is omitted. A lot with no
 * positive gain is omitted because waiting does not cut the tax. The savings
 * assume the mark does not change.
 *
 * @param lots - Open lots at the current unit price.
 * @param tradeDate - The sale date "today". Usually the scenario as-of date, or the next business day when that is the engine's trade date.
 * @param options - Rates and the window. State defaults to 0.
 * @returns Insights ordered by date, then lot id. Empty when none qualify.
 * @throws FinanceError `bad_ratio` or `bad_price` when an input is not a safe rate or cent amount.
 * Side effects: none.
 */
export function nearLongTermInsights(
  lots: readonly OpenLotMark[],
  tradeDate: IsoDate,
  options: {
    assumptions?: CostAssumptions;
    stateRate?: number;
    windowDays?: number;
  } = {},
): NearLongTermInsight[] {
  const assumptions = options.assumptions ?? DEFAULT_COST_ASSUMPTIONS;
  const stateRate = options.stateRate ?? 0;
  const windowDays = options.windowDays ?? NEAR_LONG_TERM_WINDOW_DAYS;
  const longRate = assumptions.longTermCapitalGainsRate + stateRate;
  const shortRate = assumptions.shortTermCapitalGainsRate + stateRate;
  assertRate(longRate, "long-term");
  assertRate(shortRate, "short-term");
  if (!Number.isInteger(windowDays) || windowDays < 0) {
    throw new FinanceError("bad_day_count", "The long-term window must be a non-negative integer.");
  }
  const insights: NearLongTermInsight[] = [];
  for (const lot of lots) {
    if (isLongTermHolding(lot.acquiredOn, tradeDate, assumptions.longTermHoldingDays)) continue;
    const turnsOn = turnsLongTermOn(lot.acquiredOn, assumptions.longTermHoldingDays);
    const daysRemaining = calendarDaysBetween(tradeDate, turnsOn);
    if (daysRemaining <= 0 || daysRemaining > windowDays) continue;
    const sale = planSpecificLotSale(
      {
        id: lot.lotId,
        acquiredOn: lot.acquiredOn,
        quantity: lot.quantity,
        remainingCostBasisCents: cents(lot.remainingCostBasisCents),
        eligibleForSpecificIdentification: true,
      },
      lot.quantity,
      cents(lot.unitPriceCents),
    );
    if (sale.estimatedGainCents <= 0) continue;
    const nowTax = applyRatio(sale.estimatedGainCents, shortRate);
    const laterTax = applyRatio(sale.estimatedGainCents, longRate);
    const savings = nowTax - laterTax;
    insights.push({
      lotId: lot.lotId,
      symbol: lot.symbol,
      acquiredOn: lot.acquiredOn,
      turnsLongTermOn: turnsOn,
      daysRemaining,
      illustrativeTaxSavingsCents: savings,
      sentence: `Lot ${lot.symbol} (${lot.lotId}) turns long-term on ${turnsOn}; waiting would cut illustrative tax by ${formatUsd(cents(savings))} at the current mark.`,
    });
  }
  return insights.sort(
    (left, right) =>
      left.turnsLongTermOn.localeCompare(right.turnsLongTermOn) ||
      left.lotId.localeCompare(right.lotId),
  );
}

/**
 * Tax summary for one funding-plan sale.
 * The planner fills the cash gap with gross proceeds. This summary does not
 * resize the sale. Tax uses the same within-bucket offset as `estimateCashCost`.
 * State tax is 0, matching that cost model.
 *
 * @param snapshot - Normalized snapshot, including stress and policies.
 * @param plan - A candidate. Plans with no sale return null.
 * @returns The summary, or null when the plan does not sell.
 * @throws FinanceError when a priced lot cannot be sold at its quantity, or a rate is bad.
 * Side effects: none.
 */
export function summarizeFundingPlanSales(
  snapshot: EngineSnapshot,
  plan: { id: string; actions: readonly FundingAction[] },
): IllustrativeTaxSummary | null {
  const sales = plan.actions.filter(
    (action) => action.kind === "sell_security" || action.kind === "sell_crypto",
  );
  if (sales.length === 0) return null;
  const includeCrypto = sales.some((action) => action.kind === "sell_crypto");
  const ordered = listSellableLots(snapshot, includeCrypto);
  const lots: IllustrativeSaleLot[] = [];
  const remainders = new Map<string, LotRemainder>();
  for (const action of sales) {
    lots.push(fundingLot(snapshot, plan.id, action, ordered, remainders));
  }
  const tradeDate = sales[0]?.effectiveOn ?? snapshot.asOfDate;
  return summarizeIllustrativeTax(
    lots,
    { lossOffsetWithinBucket: true, sizesToAfterTaxNet: false },
    openMarks(snapshot.holdings),
    tradeDate,
  );
}

/**
 * Tax summary for one modeled liquidation bundle.
 * Per-lot tax is the engine's `estimatedImmediateTaxCashCents`. This function
 * buckets those cents. It does not reprice the bundle. `sizesToAfterTaxNet`
 * is true because the ranker grows quantity until net covers the need.
 *
 * @param input - Legs and the book they were priced from.
 * @returns The summary. Tax is null when any leg withheld basis.
 * @throws FinanceError `bad_price` when a cent field is not a safe integer.
 * Side effects: none.
 */
export function summarizeModeledSale(input: {
  holdings: readonly Holding[];
  asOfDate: IsoDate;
  legs: readonly {
    lotId: string;
    symbol: string;
    unitsToSell: string;
    estimatedGrossCents: number;
    estimatedFeesAndSlippageCents: number;
    estimatedRealizedGainCents: number | null;
    estimatedImmediateTaxCashCents: number | null;
    longTerm: boolean | null;
    settleOn: string;
  }[];
  objective: string;
  notes: readonly string[];
  lossOffsetWithinBucket: boolean;
  stateRate?: number;
}): IllustrativeTaxSummary {
  const note = input.notes[0];
  const lots: IllustrativeSaleLot[] = input.legs.map((leg) => {
    const gain = leg.estimatedRealizedGainCents;
    const basis = gain === null ? null : leg.estimatedGrossCents - gain;
    const why = [
      `Included by the sale ranker under ${input.objective}. Quantities grow until after-tax net covers the need when tax is known.`,
      note,
    ]
      .filter((line): line is string => Boolean(line))
      .join(" ");
    return {
      lotId: leg.lotId,
      symbol: leg.symbol,
      acquiredOn: locate(input.holdings, leg.lotId)?.lot.acquiredOn ?? input.asOfDate,
      quantitySold: leg.unitsToSell,
      grossProceedsCents: leg.estimatedGrossCents,
      basisAllocatedCents: basis,
      realizedGainCents: gain,
      longTerm: leg.longTerm,
      feesCents: leg.estimatedFeesAndSlippageCents,
      estimatedTaxCents: input.lossOffsetWithinBucket ? null : leg.estimatedImmediateTaxCashCents,
      selectionReason: why,
      settleOn: leg.settleOn,
    };
  });
  const tradeDate = nextBusinessDayOnOrAfter(input.asOfDate);
  const summary = summarizeIllustrativeTax(
    lots,
    {
      lossOffsetWithinBucket: input.lossOffsetWithinBucket,
      sizesToAfterTaxNet: true,
      stateRate: input.stateRate ?? 0,
    },
    openMarks(input.holdings),
    tradeDate,
  );
  if (input.lossOffsetWithinBucket) return summary;
  return applyLegTaxes(summary, input.legs);
}

/**
 * Allocation, lot periods, policy, and concentration for one persona.
 * Marks use quantity times the unit price, in integer cents. Cash is checking
 * and savings balances. Property is not included. A `public_market_data`
 * observation is labeled live Alpaca. Every other origin is seed.
 *
 * @param input - Accounts, holdings, and saved policies.
 * @returns The book. Class weights are basis points and sum to 10,000 when anything is priced.
 * @throws FinanceError `bad_price` when a mark or basis is not a safe integer.
 * Side effects: none.
 */
export function buildPortfolioBreakdown(input: PortfolioBreakdownInput): PortfolioBreakdown {
  const assumptions = input.assumptions ?? DEFAULT_COST_ASSUMPTIONS;
  const restrictions = getEffectiveAssetRestrictions({ holdings: input.holdings }, input.policies);
  const byHolding = new Map(restrictions.holdings.map((row) => [row.holdingId, row]));
  const rows: PortfolioHoldingView[] = [];
  for (const account of input.accounts) {
    if (account.kind !== "checking" && account.kind !== "savings") continue;
    if (!account.includedInForecast || account.balanceCents === undefined) continue;
    const balance = account.balanceCents;
    assertCents(balance, account.id);
    rows.push({
      id: account.id,
      symbol: account.name,
      assetClass: "cash",
      marketValueCents: balance,
      costBasisCents: balance,
      unrealizedGainCents: 0,
      shortTermMarketValueCents: 0,
      longTermMarketValueCents: 0,
      concentrationBps: 0,
      policy: "sellable",
      policyWhy: "Cash is a balance in the allocation. It is transferred, not sold as a tax lot.",
      valuationMethod: valuationMethod(account.observation.origin),
      valuationDate: observationDate(account.observation.observedAt),
      valuationProvenance: valuationProvenance(account.observation.origin),
      lots: [],
    });
  }
  for (const holding of input.holdings) {
    const lots = holding.lots.map((lot) => lotView(holding, lot, input.asOfDate, assumptions));
    const market = sumCents(lots.map((lot) => lot.marketValueCents));
    const basis = sumCents(lots.map((lot) => lot.costBasisCents));
    const shortTerm = sumCents(
      lots.filter((lot) => lot.holdingPeriod === "short_term").map((lot) => lot.marketValueCents),
    );
    const longTerm = sumCents(
      lots.filter((lot) => lot.holdingPeriod === "long_term").map((lot) => lot.marketValueCents),
    );
    const policy = policyLabel(
      byHolding.get(holding.id),
      input.allowSales,
      holding.collateralPledged,
    );
    rows.push({
      id: holding.id,
      symbol: holding.symbol,
      assetClass: holding.assetKind,
      marketValueCents: market,
      costBasisCents: basis,
      unrealizedGainCents: market - basis,
      shortTermMarketValueCents: shortTerm,
      longTermMarketValueCents: longTerm,
      concentrationBps: 0,
      policy: policy.label,
      policyWhy: policy.why,
      valuationMethod: valuationMethod(holding.observation.origin),
      valuationDate: observationDate(holding.observation.observedAt),
      valuationProvenance: valuationProvenance(holding.observation.origin),
      lots,
    });
  }
  const total = sumCents(rows.map((row) => row.marketValueCents));
  const shares = shareBps(rows.map((row) => row.marketValueCents));
  rows.forEach((row, index) => {
    row.concentrationBps = shares[index] ?? 0;
  });
  const classes = classSlices(rows);
  const hhi = herfindahlIndex(
    rows.map((row) => ({ instrumentKey: row.id, markCents: row.marketValueCents })),
  ).hhi;
  return {
    asOfDate: input.asOfDate,
    totalMarketValueCents: total,
    classes,
    holdings: rows.sort(
      (left, right) =>
        right.marketValueCents - left.marketValueCents || left.id.localeCompare(right.id),
    ),
    hhi,
    federalLongTermRate: assumptions.longTermCapitalGainsRate,
    federalShortTermRate: assumptions.shortTermCapitalGainsRate,
    longTermHoldingDays: assumptions.longTermHoldingDays,
    nearLongTermWindowDays: input.nearLongTermWindowDays ?? NEAR_LONG_TERM_WINDOW_DAYS,
    disclaimer: ILLUSTRATIVE_TAX_DISCLAIMER,
    nearLongTerm: nearLongTermInsights(openMarks(input.holdings), input.asOfDate, {
      assumptions,
      windowDays: input.nearLongTermWindowDays ?? NEAR_LONG_TERM_WINDOW_DAYS,
    }),
    salesAllowed: input.allowSales,
    propertyOmitted: input.propertyCount > 0,
  };
}

function priceBuckets(
  gains: readonly { gainCents: number; longTerm: boolean }[],
  longRate: number,
  shortRate: number,
  lossOffsetWithinBucket: boolean,
): {
  shortTermGainCents: number;
  longTermGainCents: number;
  shortTermTaxCents: number;
  longTermTaxCents: number;
  lotTaxCents: number[];
} {
  const longTermGainCents = sumCents(
    gains.filter((row) => row.longTerm).map((row) => row.gainCents),
  );
  const shortTermGainCents = sumCents(
    gains.filter((row) => !row.longTerm).map((row) => row.gainCents),
  );
  const lotTaxCents = gains.map(() => 0);
  const taxBucket = (longTerm: boolean, rate: number): number => {
    const indexes = gains
      .map((row, index) => ({ row, index }))
      .filter((item) => item.row.longTerm === longTerm);
    const bucketGain = sumCents(indexes.map((item) => item.row.gainCents));
    if (!lossOffsetWithinBucket) {
      let tax = 0;
      for (const item of indexes) {
        const share = item.row.gainCents > 0 ? applyRatio(item.row.gainCents, rate) : 0;
        lotTaxCents[item.index] = share;
        tax += share;
      }
      return tax;
    }
    const bucketTax = bucketGain > 0 ? applyRatio(bucketGain, rate) : 0;
    const weights = indexes.map((item) => (item.row.gainCents > 0 ? item.row.gainCents : 0));
    const shares =
      bucketTax === 0 || weights.every((weight) => weight === 0)
        ? weights.map(() => 0)
        : allocateCents(cents(bucketTax), weights).map((share) => Number(share));
    indexes.forEach((item, index) => {
      lotTaxCents[item.index] = shares[index] ?? 0;
    });
    return bucketTax;
  };
  return {
    shortTermGainCents,
    longTermGainCents,
    longTermTaxCents: taxBucket(true, longRate),
    shortTermTaxCents: taxBucket(false, shortRate),
    lotTaxCents,
  };
}

/**
 * Replaces bucket tax with the sum of the ranker's per-leg tax when offset is off.
 * The bucket helper taxes each positive gain the same way. This keeps a withheld
 * leg null instead of treating it as zero.
 */
function applyLegTaxes(
  summary: IllustrativeTaxSummary,
  legs: readonly { estimatedImmediateTaxCashCents: number | null; longTerm: boolean | null }[],
): IllustrativeTaxSummary {
  if (legs.some((leg) => leg.estimatedImmediateTaxCashCents === null || leg.longTerm === null)) {
    return {
      ...summary,
      shortTermTaxCents: null,
      longTermTaxCents: null,
      estimatedTaxCents: null,
      afterTaxNetCents: null,
    };
  }
  const shortTermTaxCents = sumCents(
    legs.filter((leg) => !leg.longTerm).map((leg) => leg.estimatedImmediateTaxCashCents ?? 0),
  );
  const longTermTaxCents = sumCents(
    legs.filter((leg) => leg.longTerm).map((leg) => leg.estimatedImmediateTaxCashCents ?? 0),
  );
  const estimatedTaxCents = shortTermTaxCents + longTermTaxCents;
  return {
    ...summary,
    shortTermTaxCents,
    longTermTaxCents,
    estimatedTaxCents,
    afterTaxNetCents: summary.grossProceedsCents - summary.feesCents - estimatedTaxCents,
  };
}

/** Unsolds still in one lot after earlier slices of the same plan. */
interface LotRemainder {
  ticks: bigint;
  basisCents: number;
}

/**
 * Prices one funding-plan sale the way the scheduler did.
 * Later slices of the same lot use the basis and quantity still left, and the
 * quantity is the largest one whose proceeds do not exceed the action. Pricing
 * every slice against the original lot, or picking the smallest quantity that
 * hits the proceeds, disagrees with `estimateCashCost` by a cent.
 */
function fundingLot(
  snapshot: EngineSnapshot,
  planId: string,
  action: FundingAction,
  ordered: readonly { lotId: string; symbol: string; gainRatio: number }[],
  remainders: Map<string, LotRemainder>,
): IllustrativeSaleLot {
  const located = locate(snapshot.holdings, action.sourceId);
  const position = ordered.findIndex((lot) => lot.lotId === action.sourceId);
  const reason = selectionReason(planId, position, ordered.length);
  if (!located) {
    return unknownLot(action, reason);
  }
  const { holding, lot } = located;
  const unitPrice = saleUnitPrice(holding.unitPriceCents, snapshot.stressMarketDrop);
  let remainder = remainders.get(lot.id);
  if (!remainder) {
    try {
      remainder = { ticks: parseQuantity(lot.quantity), basisCents: lot.remainingCostBasisCents };
    } catch {
      return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
    }
    remainders.set(lot.id, remainder);
  }
  if (remainder.ticks <= 0n) return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
  let quantity: string;
  try {
    quantity = quantityForProceeds(unitPrice, action.amountCents, formatQuantity(remainder.ticks));
  } catch {
    return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
  }
  if (quantity === "0") return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
  let sale;
  try {
    sale = planSpecificLotSale(
      {
        id: lot.id,
        acquiredOn: lot.acquiredOn,
        quantity: formatQuantity(remainder.ticks),
        remainingCostBasisCents: cents(remainder.basisCents),
        eligibleForSpecificIdentification: lot.eligibleForSpecificIdentification,
      },
      quantity,
      cents(unitPrice),
    );
  } catch {
    return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
  }
  if (sale.proceedsCents !== action.amountCents) {
    return unknownLot(action, reason, holding.symbol, lot.acquiredOn);
  }
  remainder.ticks -= parseQuantity(sale.quantitySold);
  remainder.basisCents -= sale.basisAllocatedCents;
  const longTerm = isLongTermHolding(lot.acquiredOn, action.effectiveOn);
  return {
    lotId: lot.id,
    symbol: holding.symbol,
    acquiredOn: lot.acquiredOn,
    quantitySold: sale.quantitySold,
    grossProceedsCents: sale.proceedsCents,
    basisAllocatedCents: sale.basisAllocatedCents,
    realizedGainCents: sale.estimatedGainCents,
    longTerm,
    feesCents: 0,
    estimatedTaxCents: null,
    selectionReason: reason,
    settleOn: action.expectedSettlementOn,
  };
}

/**
 * Plain sentence of the realized gain, the taxable gain, and the tax.
 * Lots are summed by symbol in sale order. A negative bucket has taxable gain
 * of 0. The tax is the summary's bucket tax, which is 0 when the net is a loss.
 *
 * @param summary - Priced lots from `summarizeFundingPlanSales`. Cents are integers.
 * @returns A sentence such as `Sale math: DROP loss $160.01, NVDA gain $138.50, net gain -$21.51, taxable gain $0.00, so tax $0.00.`
 *   Null when any lot withheld its gain or the tax was not priced.
 * Side effects: none.
 */
export function describeSaleMath(summary: IllustrativeTaxSummary): string | null {
  if (summary.estimatedTaxCents === null) return null;
  if (summary.lots.some((lot) => lot.realizedGainCents === null)) return null;
  const bySymbol: { symbol: string; gainCents: number }[] = [];
  for (const lot of summary.lots) {
    const gain = lot.realizedGainCents ?? 0;
    const existing = bySymbol.find((row) => row.symbol === lot.symbol);
    if (existing) existing.gainCents += gain;
    else bySymbol.push({ symbol: lot.symbol, gainCents: gain });
  }
  if (bySymbol.length === 0) return null;
  const net = bySymbol.reduce((sum, row) => sum + row.gainCents, 0);
  const taxable =
    Math.max(summary.longTermGainCents ?? 0, 0) + Math.max(summary.shortTermGainCents ?? 0, 0);
  const parts = bySymbol.map((row) => {
    if (row.gainCents < 0) return `${row.symbol} loss ${formatUsd(cents(-row.gainCents))}`;
    return `${row.symbol} gain ${formatUsd(cents(row.gainCents))}`;
  });
  return `Sale math: ${parts.join(", ")}, net gain ${formatUsd(cents(net))}, taxable gain ${formatUsd(cents(taxable))}, so tax ${formatUsd(cents(summary.estimatedTaxCents))}.`;
}

function selectionReason(planId: string, position: number, count: number): string {
  const place = position >= 0 ? `${position + 1} of ${count}` : "not in the sellable order";
  if (planId.includes("highest-tax")) {
    return `This candidate keeps only the highest estimated-gain security lot. listSellableLots orders by gain ratio ascending, then lot id, and this mode uses the last security lot (${place}). The gap is filled with gross proceeds. Illustrative tax is a separate cost.`;
  }
  if (planId.includes("hybrid")) {
    return `This hybrid sells about half of the gap that remains after cash, still in ascending gain-ratio order (${place} of the sellable list). The rest is a draw. Gross proceeds fill the sale portion. Illustrative tax is a separate cost.`;
  }
  return `Specific lots are sold in ascending estimated gain ratio, then lot id. This lot is ${place}. Earlier lots are used first because their estimated gain is lower. The funding gap is filled with gross proceeds. Illustrative tax is a separate cost, not a reduction of that gap.`;
}

function unknownLot(
  action: FundingAction,
  reason: string,
  symbol = action.sourceId,
  acquiredOn: IsoDate = action.effectiveOn,
): IllustrativeSaleLot {
  return {
    lotId: action.sourceId,
    symbol,
    acquiredOn,
    quantitySold: "0",
    grossProceedsCents: action.amountCents,
    basisAllocatedCents: null,
    realizedGainCents: null,
    longTerm: null,
    feesCents: 0,
    estimatedTaxCents: null,
    selectionReason: `${reason} The sale cents could not be tied to a lot quantity, so this lot's tax was not invented.`,
    settleOn: action.expectedSettlementOn,
  };
}

function saleUnitPrice(unitPriceCents: number, stressMarketDrop: number): number {
  if (stressMarketDrop <= 0) return unitPriceCents;
  return applyRatio(unitPriceCents, 1 - stressMarketDrop);
}

function lotView(
  holding: Holding,
  lot: Holding["lots"][number],
  asOfDate: IsoDate,
  assumptions: CostAssumptions,
): PortfolioLotView {
  assertCents(lot.remainingCostBasisCents, lot.id);
  const market = proceedsForQuantity(parseQuantity(lot.quantity), holding.unitPriceCents);
  const longTerm = isLongTermHolding(lot.acquiredOn, asOfDate, assumptions.longTermHoldingDays);
  return {
    lotId: lot.id,
    acquiredOn: lot.acquiredOn,
    quantity: lot.quantity,
    marketValueCents: market,
    costBasisCents: lot.remainingCostBasisCents,
    unrealizedGainCents: market - lot.remainingCostBasisCents,
    holdingPeriod: longTerm ? "long_term" : "short_term",
  };
}

function policyLabel(
  restriction:
    | {
        rule: string;
        reasonCodes: readonly string[];
        maxUnitsSellable: string | null;
        alreadyPledged: boolean;
        minUnitsHeld: string | null;
      }
    | undefined,
  allowSales: boolean,
  pledged: boolean,
): { label: PortfolioPolicyLabel; why: string } {
  if (!restriction) {
    return {
      label: "restricted",
      why: "The holding could not be matched to a policy result, so it is not treated as sellable.",
    };
  }
  if (
    restriction.rule === "never_sell" ||
    restriction.reasonCodes.includes("POLICY_ASSET_PROTECTED")
  ) {
    return {
      label: "never_sell",
      why: "A saved never-sell rule blocks every sale of this holding. The engine will not propose one.",
    };
  }
  if (
    restriction.reasonCodes.includes("POLICY_AMBIGUOUS_ASSET") ||
    restriction.maxUnitsSellable === null
  ) {
    return {
      label: "restricted",
      why: "The units or the instrument could not be verified, so the engine will not sell this holding.",
    };
  }
  if (pledged || restriction.alreadyPledged) {
    return {
      label: "restricted",
      why: "This holding is pledged. The engine does not sell it as if it were free.",
    };
  }
  if (!allowSales) {
    return {
      label: "restricted",
      why: "This persona's policy sets allowSales to false, so the engine does not propose investment sales.",
    };
  }
  if (restriction.rule === "min_units_held") {
    return {
      label: "restricted",
      why: `A minimum-units rule keeps ${restriction.minUnitsHeld ?? "a floor"} unsold. Only the amount above that floor can be proposed.`,
    };
  }
  if (
    restriction.rule === "approval_required" ||
    restriction.reasonCodes.includes("POLICY_CONFIRMATION_REQUIRED")
  ) {
    return {
      label: "restricted",
      why: "A sale can be proposed and still needs approval. Nothing is submitted.",
    };
  }
  if (
    restriction.rule === "avoid_selling" ||
    restriction.reasonCodes.includes("POLICY_AVOID_SELLING")
  ) {
    return {
      label: "restricted",
      why: "Marked avoid selling. The engine may still propose it and will say the preference was not satisfied.",
    };
  }
  return {
    label: "sellable",
    why: "No saved restriction blocks a modeled sale. A proposal still needs approval and is not an order.",
  };
}

function classSlices(rows: readonly PortfolioHoldingView[]): PortfolioClassSlice[] {
  const order: PortfolioAssetClass[] = ["cash", "stock", "etf", "crypto", "bond"];
  const totals = new Map<PortfolioAssetClass, number>();
  for (const row of rows) {
    totals.set(row.assetClass, (totals.get(row.assetClass) ?? 0) + row.marketValueCents);
  }
  const present = order.filter((assetClass) => (totals.get(assetClass) ?? 0) > 0);
  const weights = shareBps(present.map((assetClass) => totals.get(assetClass) ?? 0));
  return present.map((assetClass, index) => ({
    assetClass,
    marketValueCents: totals.get(assetClass) ?? 0,
    weightBps: weights[index] ?? 0,
  }));
}

function shareBps(values: readonly number[]): number[] {
  const weights = values.map((value) => (value > 0 ? value : 0));
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  return allocateCents(cents(10_000), weights).map((share) => Number(share));
}

function openMarks(holdings: readonly Holding[]): OpenLotMark[] {
  const marks: OpenLotMark[] = [];
  for (const holding of holdings) {
    for (const lot of holding.lots) {
      marks.push({
        lotId: lot.id,
        symbol: holding.symbol,
        acquiredOn: lot.acquiredOn,
        quantity: lot.quantity,
        unitPriceCents: holding.unitPriceCents,
        remainingCostBasisCents: lot.remainingCostBasisCents,
      });
    }
  }
  return marks;
}

function locate(holdings: readonly Holding[], lotId: string) {
  for (const holding of holdings) {
    const lot = holding.lots.find((row) => row.id === lotId);
    if (lot) return { holding, lot };
  }
  return null;
}

function valuationMethod(origin: string): string {
  return origin === "public_market_data" ? "Live Alpaca" : "Seed scenario";
}

function valuationProvenance(origin: string): ValuationProvenance {
  return origin === "public_market_data" ? "live_alpaca" : "seed";
}

function observationDate(observedAt: string): string {
  return observedAt.slice(0, 10);
}

function sumCents(values: readonly number[]): number {
  return values.reduce((sum, value) => {
    assertCents(value, "amount");
    return sum + value;
  }, 0);
}

function assertCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new FinanceError("bad_price", `${label} must be an integer number of cents.`);
  }
}

function assertRate(rate: number, label: string): void {
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new FinanceError(
      "bad_ratio",
      `The ${label} tax rate must be a decimal from 0 through 1.`,
    );
  }
}
