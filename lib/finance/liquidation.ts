/**
 * @module
 * Lot-level liquidation comparison.
 *
 * The function ranks modeled sale bundles that try to raise a net cash need.
 * It does not submit orders, and it does not change `optimizeFunding`.
 * Prices come from the caller. A fixture price stays a fixture price.
 *
 * Caps come from `EffectiveAssetRestrictions`. This module does not merge
 * policies and does not re-rank `ASSET_RULE_PRECEDENCE`. `applyHoldingCaps`
 * shrinks lots. `validateSaleLegs` checks the quantities that were chosen.
 */
import type {
  AssetPolicy,
  EffectiveAssetRestrictions,
  Holding,
  HoldingKind,
  HoldingSaleRestriction,
  IsoDate,
  TaxLot,
} from "@/lib/contracts";
import { canonicalInstrumentKey, cents, isoDate } from "@/lib/contracts";
import {
  applyHoldingCaps,
  validateSaleLegs,
  type CappableLot,
} from "@/lib/finance/assetPolicyRules";
import { FinanceError } from "@/lib/finance/errors";
import { formatQuantity, parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import {
  addBusinessDays,
  addCalendarDays,
  calendarDaysBetween,
  isBusinessDay,
  nextBusinessDayOnOrAfter,
} from "@/lib/finance/dates";
import { allocateCents, applyRatio, applyRatioFloor } from "@/lib/finance/money";
import {
  ANNUALIZATION_CRYPTO,
  ANNUALIZATION_EQUITY,
  portfolioAnnualizedVolatility,
  type CloseSeries,
} from "@/lib/finance/marketMetrics";
import { herfindahlIndex } from "@/lib/finance/portfolioRisk";
import { planSpecificLotSale } from "@/lib/finance/taxLots";

/** Hard cap. Callers cannot ask for a wider search. */
export const MAX_LIQUIDATION_CANDIDATES = 25;

/** A lot is long-term when the trade date is more than this many calendar days after `acquiredOn`. */
export const LONG_TERM_HOLDING_DAYS = 365;

/**
 * Sale-price window. The unit price stays a fixture: `provenance` is `fixture`
 * and `source` is `scenario` or `manual_demo`. A live vendor price is rejected.
 * Historical closes may be attached separately. Those closes are `live` only
 * when `historySource` is `alpaca`.
 */
export interface LiquidationMarketObservation {
  instrumentKey: string;
  assetKind: HoldingKind;
  source: "scenario" | "manual_demo";
  provenance: "fixture";
  /** ISO-8601 timestamp with an offset. Scenario clocks are allowed. */
  observedAt: string;
  /** Same shape as `observedAt`. When nothing was fetched, this echoes `observedAt`. */
  retrievedAt: string;
  currency: "USD";
  /** Fiat cents for one whole unit. This sale mark stays a fixture. */
  priceCents: number;
  /** Oldest-first closes in cents. Omitted when history was not supplied. */
  dailyClosesCents?: number[];
  /** `YYYY-MM-DD` dates, same length as `dailyClosesCents` when present. */
  dailyClosesDates?: string[];
  /**
   * Provenance of `dailyClosesCents`. Omitted when no history was supplied.
   * `live` is legal only with `historySource: "alpaca"`.
   */
  historyProvenance?: "live" | "fixture";
  /** `alpaca` only for observed closes. A fixture row must not use it. */
  historySource?: "alpaca" | "scenario";
  /** `stale` is a cached Alpaca window after a failed refresh. */
  historyStatus?: "live" | "stale" | "scenario" | "unavailable";
  /** Why history is fixture or stale. No secrets and no response body. */
  historyFallbackReason?: string | null;
  /** Feed name such as `iex`, or `us` for crypto. Null when no feed was read. */
  historyFeed?: string | null;
  /** Optional. Zero is reported. Missing volume is not turned into a slippage estimate. */
  latestDailyDollarVolume?: number;
  status: "scenario" | "stale" | "unavailable";
}

/**
 * Daily closes a caller wants considered for volatility.
 * Only `provenance: "live"` with `source: "alpaca"` is copied onto an observation.
 */
export interface DailyCloseHistory {
  instrumentKey: string;
  provenance: "live" | "fixture";
  source: "alpaca" | "scenario";
  status: "live" | "stale" | "scenario" | "unavailable";
  /** Safe reason. No secrets and no provider body. */
  fallbackReason: string | null;
  /** Feed label, or null when the row is a fixture. */
  feed: string | null;
  /** Positive integer cents, oldest first. */
  closesCents: readonly number[];
  /** `YYYY-MM-DD` dates, same length as `closesCents`. */
  dates: readonly string[];
}

/**
 * Copies observed daily closes onto fixture sale observations.
 * The sale `provenance` and `source` are left unchanged. Closes are copied
 * only when history is `live` and `source` is `alpaca`, the status is `live`
 * or `stale`, and every close is a positive integer cent on a strictly
 * increasing `YYYY-MM-DD` date. Any other row is ignored, including a fixture
 * row that names Alpaca.
 *
 * @param observations - Fixture sale marks. This array is not mutated.
 * @param history - Normalized closes in integer cents.
 * @returns New observations. Invalid or non-Alpaca rows are returned as they were.
 * Side effects: none.
 */
export function applyDailyCloseHistory(
  observations: readonly LiquidationMarketObservation[],
  history: readonly DailyCloseHistory[],
): LiquidationMarketObservation[] {
  const byKey = new Map<string, DailyCloseHistory>();
  for (const row of history) byKey.set(row.instrumentKey.toUpperCase(), row);
  return observations.map((observation) => {
    const row = byKey.get(observation.instrumentKey.toUpperCase());
    if (!row || row.provenance !== "live" || row.source !== "alpaca") return observation;
    if (row.status !== "live" && row.status !== "stale") return observation;
    if (!usableCloseHistory(row.closesCents, row.dates)) return observation;
    return {
      ...observation,
      dailyClosesCents: [...row.closesCents],
      dailyClosesDates: [...row.dates],
      historyProvenance: "live",
      historySource: "alpaca",
      historyStatus: row.status,
      historyFallbackReason: row.fallbackReason,
      historyFeed: row.feed,
    };
  });
}

/**
 * @param closes - Integer cents.
 * @param dates - Calendar dates.
 * @returns True when the series can be handed to the volatility math.
 * Side effects: none.
 */
function usableCloseHistory(closes: readonly number[], dates: readonly string[]): boolean {
  if (closes.length === 0 || closes.length !== dates.length) return false;
  for (let index = 0; index < closes.length; index += 1) {
    const close = closes[index];
    const date = dates[index];
    if (!Number.isSafeInteger(close) || (close ?? 0) <= 0) return false;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    if (index > 0 && date <= (dates[index - 1] ?? "")) return false;
  }
  return true;
}

/** Units already pledged. Omit `pledgedUnits` when the breakdown is unknown. */
export interface LiquidationPledge {
  holdingId: string;
  /** Decimal units. Unknown when the property is omitted. */
  pledgedUnits?: string;
}

/** Existing line whose capacity is recomputed after a modeled sale. */
export interface LiquidationCollateralLine {
  id: string;
  collateralHoldingIds: readonly string[];
  /** Integer cents currently drawn. */
  outstandingBalanceCents: number;
  /** Decimal covenant. `0.5` is 50%. */
  maxLtv: number;
  /** Decimal decline applied to remaining marks before the covenant. `0` leaves marks unchanged. */
  marketDrop?: number;
}

/** One modeled lot sale. Every cent field is an integer. Nothing here is an execution. */
export interface LiquidationSaleLeg {
  holdingId: string;
  instrumentKey: string;
  symbol: string;
  lotId: string;
  /** Decimal quantity string. */
  unitsToSell: string;
  /** Fixture unit price in cents. */
  estimatedUnitPriceCents: number;
  estimatedGrossCents: number;
  estimatedFeesAndSlippageCents: number;
  /** Null when cost basis was withheld. */
  estimatedRealizedGainCents: number | null;
  /** Null when basis was withheld. Never negative while loss offset is off. */
  estimatedImmediateTaxCashCents: number | null;
  /** Gross minus fees minus illustrative tax. Null when tax is unknown. */
  estimatedNetProceedsCents: number | null;
  /** `YYYY-MM-DD` settlement date. */
  settleOn: string;
  longTerm: boolean | null;
  priceProvenance: "fixture";
  priceSource: "scenario" | "manual_demo" | "holding_mark";
}

/** Capacity of one line after the modeled sale. */
export interface LiquidationCollateralCheck {
  lineId: string;
  stressedCollateralCents: number;
  capacityCents: number;
  outstandingBalanceCents: number;
  shortfall: boolean;
}

/** Objective the candidate was sorted for. */
export type LiquidationObjective = "lowest_modeled_cost" | "preserve_diversification" | "balanced";

/** Component values behind the sort. Missing inputs stay null. */
export interface LiquidationScoreComponents {
  /** Fees plus illustrative tax, in cents. Null when any leg's tax is unknown. */
  immediateCashCostCents: number | null;
  /** `concentrationAfter - concentrationBefore`, six decimal places. Null when either HHI is null. */
  concentrationDelta: number | null;
  /** `volatilityAfter - volatilityBefore`. Null when either side was withheld. */
  volatilityDelta: number | null;
  /** Weighted tradeoff. Null when cost or concentration is unknown. Not an optimality claim. */
  balancedScore: number | null;
  balancedWeights: { cost: number; concentration: number; volatility: number } | null;
}

/** One bundle of modeled sales. */
export interface LiquidationCandidate {
  /** Stable id from the lot quantities. The objective is not part of the id. */
  id: string;
  planSnapshotVersion: number;
  cashNeedCents: number;
  legs: LiquidationSaleLeg[];
  estimatedNetProceedsCents: number | null;
  /** Cents still short of the net need. The full need when net proceeds are unknown. */
  fundingShortfallCents: number;
  /** Net proceeds above the need. Zero when the bundle does not clear the need. */
  extraCashCents: number;
  concentrationBefore: number | null;
  concentrationAfter: number | null;
  annualizedVolatilityBefore: number | null;
  annualizedVolatilityAfter: number | null;
  marketEvidenceStatus: "scenario_only" | "partial" | "unavailable";
  hardConstraintViolations: string[];
  softPolicyWarnings: string[];
  scoreExplanation: string[];
  strategyType: LiquidationObjective;
  scoreComponents: LiquidationScoreComponents;
  collateralChecks: LiquidationCollateralCheck[];
  /**
   * True only when there is no hard violation, tax and net proceeds are known,
   * and net proceeds cover the cash need.
   */
  feasible: boolean;
  /** Always true. This object is an analysis, not a fill. */
  simulated: true;
}

/** A holding as the comparison saw it. */
export interface LiquidationHoldingSummary {
  holdingId: string;
  symbol: string;
  instrumentKey: string;
  /** Integer cents, or null when no fixture price was usable. */
  markCents: number | null;
  provenance: "fixture";
  priceStatus: "scenario" | "stale" | "unavailable";
  annualizedVolatility: number | null;
  volatilityFactor: typeof ANNUALIZATION_EQUITY | typeof ANNUALIZATION_CRYPTO | null;
  excludedReason: string | null;
}

/** Ranked bundles for one objective. */
export interface LiquidationRanking {
  candidates: LiquidationCandidate[];
  excluded: { instrumentKey: string; holdingId: string; reasonCode: string }[];
  warnings: string[];
  marketEvidenceStatus: "scenario_only" | "partial" | "unavailable";
  holdings: LiquidationHoldingSummary[];
  /** HHI of the book before any modeled sale. */
  concentration: number | null;
}

/** Inputs for {@link rankLiquidationCandidates}. Money is integer cents. */
export interface RankLiquidationInput {
  snapshotVersion: number;
  holdings: readonly Holding[];
  /**
   * Merged caps from `getEffectiveAssetRestrictions`. Precedence is already
   * decided. This function passes the object to `applyHoldingCaps`.
   */
  restrictions: EffectiveAssetRestrictions;
  /**
   * Policies that produced `restrictions`. `validateSaleLegs` reads this list.
   * Pass `[]` when the session has no confirmed restriction. An empty list
   * accepts every leg.
   */
  policies: readonly AssetPolicy[];
  marketObservations: readonly LiquidationMarketObservation[];
  /** Positive integer cents of cash that must remain after fees and illustrative tax. */
  netCashNeedCents: number;
  /** `YYYY-MM-DD`. Settlement after this date is rejected. */
  cashNeededOn: string;
  /** `YYYY-MM-DD` scenario date. The trade date is this day, or the next business day. */
  asOfDate: string;
  taxAssumptions: {
    /** Decimal. `0.15` is 15%. */
    federalLongTermRate: number;
    /** Decimal. `0.22` is 22%. */
    federalShortTermRate: number;
    /** Decimal. `0` means no state tax was supplied. */
    stateRate: number;
    /**
     * When false, a loss does not reduce tax on gains and does not create a credit.
     * Omitted is false.
     */
    lossOffsetAssumed?: boolean;
  };
  executionAssumptions: {
    /** Business days after the trade date for stock, ETF, and bond sales. Scenario default is 1. */
    equitySettlementBusinessDays: number;
    /** Calendar days after the trade date before crypto proceeds are treated as available. */
    cryptoAccessDays: number;
    /** Integer cents charged on every leg. Not inferred from volume. */
    fixedFeeCents: number;
    /** Basis points of gross proceeds, keyed by instrument key or symbol. Missing keys use 0. */
    spreadBpsByInstrument?: Readonly<Record<string, number>>;
  };
  objective: LiquidationObjective;
  /** Default 25. Values above 25 are capped and produce a warning. */
  maxCandidates?: number;
  /** Lot ids whose basis must not be invented. Tax and net stay null. */
  basisUnavailableLotIds?: readonly string[];
  /** Pledge breakdowns. A pledged holding with no row is excluded entirely. */
  pledges?: readonly LiquidationPledge[];
  /** Lines to re-check after the sale. Crypto holdings are ignored inside the sum. */
  collateralLines?: readonly LiquidationCollateralLine[];
  /**
   * Decimal haircut applied only to observations with status `stale`.
   * `0.05` prices the lot at 95% of the stale mark and labels it a scenario haircut.
   * Omitted means 0: the stale mark is used and the evidence status is `partial`.
   */
  staleHaircutRatio?: number;
}

interface PricedLot {
  holdingId: string;
  accountId: string;
  instrumentKey: string;
  symbol: string;
  assetKind: HoldingKind;
  lotId: string;
  acquiredOn: IsoDate;
  availableTicks: bigint;
  taxLot: TaxLot;
  unitPriceCents: number;
  basisKnown: boolean;
  longTerm: boolean;
  spreadBps: number;
  fixedFeeCents: number;
  /** Decimal rate used only to order lots. The priced tax uses the same rate. */
  taxRate: number;
  priceSource: "scenario" | "manual_demo" | "holding_mark";
  soft: string[];
}

interface BookHolding {
  holdingId: string;
  accountId: string;
  symbol: string;
  instrumentKey: string;
  assetKind: HoldingKind;
  unitPriceCents: number;
  totalTicks: bigint;
  markCents: number | null;
  priceStatus: "scenario" | "stale" | "unavailable";
  priceSource: "scenario" | "manual_demo" | "holding_mark";
  excludedReason: string | null;
  seriesCloses: number[] | null;
  seriesDates: string[] | null;
  lots: PricedLot[];
}

interface Slice {
  lot: PricedLot;
  ticks: bigint;
}

interface LegDraft {
  leg: LiquidationSaleLeg;
  gain: number | null;
  tax: number | null;
  soft: string[];
}

/**
 * Ranks modeled sale bundles for one objective.
 * The search builds at most 25 distinct lot combinations: single-lot covers,
 * three greedy orders, a proportional trim, and 50/50 splits of the largest
 * holdings. Hard violations sort after bundles that can fund. Loss offset is
 * off unless `taxAssumptions.lossOffsetAssumed` is exactly true.
 *
 * @param input - Holdings, merged restrictions, the policies behind them, fixture observations, the net need, and assumptions.
 * @returns Candidates sorted for `input.objective`, exclusions, and warnings. The list length is at most 25.
 * @throws FinanceError `bad_amount` when the cash need is not a positive integer.
 * @throws FinanceError `bad_date` when a scenario date is not a real `YYYY-MM-DD`.
 * @throws FinanceError `bad_price` when a price, fee, or close is not a safe non-negative integer, or a fixture observation is not tagged `fixture`.
 * @throws FinanceError `bad_quantity` when units, pledges, or lot totals are inconsistent.
 * @throws FinanceError `duplicate_lot` when a lot id repeats.
 * @throws FinanceError `bad_ratio` when a tax rate, haircut, or LTV is outside its range.
 * Side effects: none. The input arrays are not mutated.
 */
export function rankLiquidationCandidates(input: RankLiquidationInput): LiquidationRanking {
  const need = input.netCashNeedCents;
  if (!Number.isSafeInteger(need) || need <= 0) {
    throw new FinanceError(
      "bad_amount",
      "Net cash need must be a positive integer number of cents.",
    );
  }
  const asOf = parseDay(input.asOfDate, "asOfDate");
  const deadline = parseDay(input.cashNeededOn, "cashNeededOn");
  const tradeDate = isBusinessDay(asOf) ? asOf : nextBusinessDayOnOrAfter(asOf);
  const lossOffset = input.taxAssumptions.lossOffsetAssumed === true;
  assertRates(input);
  assertExecution(input);
  const cap = resolveCap(input.maxCandidates);
  const context: PricingContext = {
    input,
    need,
    deadline,
    tradeDate,
    lossOffset,
    longRate: input.taxAssumptions.federalLongTermRate + input.taxAssumptions.stateRate,
    shortRate: input.taxAssumptions.federalShortTermRate + input.taxAssumptions.stateRate,
  };

  const built = buildBook(context);
  const warnings = [...built.warnings];
  if (input.maxCandidates !== undefined && input.maxCandidates > MAX_LIQUIDATION_CANDIDATES) {
    warnings.push("max_candidates_capped_at_25: The search never returns more than 25 bundles.");
  }
  warnings.push(
    "scenario_prices: Prices used here are fixture marks. They are not live quotes and they are not orders.",
  );
  if (!lossOffset) {
    warnings.push(
      "loss_offset_disabled: Loss offset is off. A modeled loss does not reduce tax cash and is not a credit.",
    );
  }
  const liveHistory = input.marketObservations.some(
    (row) => row.historyProvenance === "live" && row.historySource === "alpaca",
  );
  if (built.evidence === "scenario_only" && !liveHistory) {
    warnings.push("market_evidence_scenario_only: No live market observation was supplied.");
  }
  if (liveHistory) {
    const staleHistory = input.marketObservations.some(
      (row) => row.historyProvenance === "live" && row.historyStatus === "stale",
    );
    warnings.push(
      staleHistory
        ? "market_history_stale: Volatility uses cached Alpaca daily closes after a failed refresh. Sale prices remain fixture marks. Historical volatility is not a forecast."
        : "market_history_live: Volatility uses Alpaca daily closes. Sale prices remain fixture marks. A single-exchange feed is not the consolidated tape. Historical volatility is not a forecast.",
    );
  }
  const missingVolume = input.marketObservations.some(
    (row) => row.latestDailyDollarVolume === undefined,
  );
  if (input.marketObservations.length === 0 || missingVolume) {
    warnings.push(
      "volume_not_provided: Daily volume was not used. Fees are the supplied fixed fee and spread, not an inferred impact.",
    );
  }

  const pool: LiquidationCandidate[] = [];
  const seen = new Set<string>();
  const push = (slices: Slice[]) => {
    if (pool.length >= cap) return;
    const merged = mergeSlices(slices);
    if (merged.length === 0) return;
    const id = signature(merged);
    if (seen.has(id)) return;
    seen.add(id);
    pool.push(realize(context, built, merged, id));
  };

  const sellable = built.lots;
  for (const lot of sellable) {
    if (!lot.basisKnown) {
      push([{ lot, ticks: lot.availableTicks }]);
      continue;
    }
    push(greedy(context, [lot], need));
  }
  push(greedy(context, sortLots(sellable, "tax"), need));
  push(greedy(context, sortLots(sellable, "largest"), need));
  push(greedy(context, sortLots(sellable, "smallest"), need));
  push(proportional(context, sellable, need));
  for (const pair of splitPairs(built.holdings)) {
    push(splitHalf(context, pair[0], pair[1], need));
  }
  if (!pool.some((candidate) => candidate.feasible)) {
    push(
      sellable.filter((lot) => lot.basisKnown).map((lot) => ({ lot, ticks: lot.availableTicks })),
    );
  }

  const ranked = [...pool].sort((left, right) => compareCandidates(left, right, input.objective));
  const limited = ranked.slice(0, cap).map((candidate, index) => ({
    ...candidate,
    strategyType: input.objective,
    scoreExplanation: [
      ...candidate.scoreExplanation,
      `Rank ${index + 1} of ${Math.min(ranked.length, cap)} under ${input.objective}.`,
    ],
  }));

  return {
    candidates: limited,
    excluded: built.excluded,
    warnings,
    marketEvidenceStatus: built.evidence,
    holdings: built.summaries,
    concentration: built.concentration,
  };
}

interface PricingContext {
  input: RankLiquidationInput;
  need: number;
  deadline: IsoDate;
  tradeDate: IsoDate;
  lossOffset: boolean;
  longRate: number;
  shortRate: number;
}

interface BuiltBook {
  holdings: BookHolding[];
  lots: PricedLot[];
  excluded: { instrumentKey: string; holdingId: string; reasonCode: string }[];
  warnings: string[];
  evidence: "scenario_only" | "partial" | "unavailable";
  summaries: LiquidationHoldingSummary[];
  concentration: number | null;
}

/**
 * @param value - Candidate date.
 * @param label - Field name for the error.
 * @returns A branded scenario date.
 * @throws FinanceError `bad_date` when the value is not a real calendar day.
 * Side effects: none.
 */
function parseDay(value: string, label: string): IsoDate {
  try {
    return isoDate(value);
  } catch {
    throw new FinanceError("bad_date", `${label} must be a real YYYY-MM-DD date.`);
  }
}

/**
 * @param input - Tax rates and the optional stale haircut.
 * @throws FinanceError `bad_ratio` when a rate is outside 0..1 or the combined rate exceeds 1.
 * Side effects: none.
 */
function assertRates(input: RankLiquidationInput): void {
  const tax = input.taxAssumptions;
  for (const [label, rate] of [
    ["federalLongTermRate", tax.federalLongTermRate],
    ["federalShortTermRate", tax.federalShortTermRate],
    ["stateRate", tax.stateRate],
  ] as const) {
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
      throw new FinanceError("bad_ratio", `${label} must be a decimal from 0 to 1.`);
    }
  }
  if (tax.federalLongTermRate + tax.stateRate > 1 || tax.federalShortTermRate + tax.stateRate > 1) {
    throw new FinanceError("bad_ratio", "Federal plus state tax rate must not exceed 1.");
  }
  const haircut = input.staleHaircutRatio ?? 0;
  if (!Number.isFinite(haircut) || haircut < 0 || haircut > 1) {
    throw new FinanceError("bad_ratio", "staleHaircutRatio must be a decimal from 0 to 1.");
  }
}

/**
 * @param input - Settlement and fee assumptions.
 * @throws FinanceError `bad_day_count` or `bad_price` when an assumption is unusable.
 * Side effects: none.
 */
function assertExecution(input: RankLiquidationInput): void {
  const execution = input.executionAssumptions;
  if (
    !Number.isInteger(execution.equitySettlementBusinessDays) ||
    execution.equitySettlementBusinessDays < 0
  ) {
    throw new FinanceError(
      "bad_day_count",
      "Equity settlement lag must be a non-negative integer.",
    );
  }
  if (!Number.isInteger(execution.cryptoAccessDays) || execution.cryptoAccessDays < 0) {
    throw new FinanceError("bad_day_count", "Crypto access days must be a non-negative integer.");
  }
  if (!Number.isSafeInteger(execution.fixedFeeCents) || execution.fixedFeeCents < 0) {
    throw new FinanceError(
      "bad_price",
      "Fixed fee must be a non-negative integer number of cents.",
    );
  }
  for (const [key, bps] of Object.entries(execution.spreadBpsByInstrument ?? {})) {
    if (!Number.isFinite(bps) || bps < 0 || bps > 10_000) {
      throw new FinanceError(
        "bad_ratio",
        `Spread for ${key} must be between 0 and 10000 basis points.`,
      );
    }
  }
}

/**
 * @param requested - Caller cap. Omitted means 25.
 * @returns A cap from 1 through 25.
 * @throws FinanceError `bad_amount` when the requested cap is below 1.
 * Side effects: none.
 */
function resolveCap(requested: number | undefined): number {
  if (requested === undefined) return MAX_LIQUIDATION_CANDIDATES;
  if (!Number.isInteger(requested) || requested < 1) {
    throw new FinanceError("bad_amount", "maxCandidates must be a positive integer.");
  }
  return Math.min(MAX_LIQUIDATION_CANDIDATES, requested);
}

/**
 * @param context - Validated run.
 * @returns Sellable lots, exclusions, and the pre-sale book.
 * @throws FinanceError when holdings, lots, or pledges are internally inconsistent.
 * Side effects: none.
 */
function buildBook(context: PricingContext): BuiltBook {
  const { input, tradeDate } = context;
  const seenLots = new Set<string>();
  const observations = indexObservations(input.marketObservations);
  const pledges = indexPledges(input.pledges ?? []);
  const unavailableBasis = new Set(input.basisUnavailableLotIds ?? []);
  const holdings: BookHolding[] = [];
  const excluded: BuiltBook["excluded"] = [];
  const warnings: string[] = [];
  const pending: PendingLot[] = [];
  const breakdownHoldings = new Set<string>();
  const restrictionByHolding = new Map(
    input.restrictions.holdings.map((row) => [row.holdingId, row]),
  );
  let sawStale = false;
  let sawMissing = false;
  let sawPriced = false;
  if (input.restrictions.status === "failed_closed") {
    warnings.push(
      "restrictions_failed_closed: At least one instrument could not be resolved. Holdings with an unverified cap are not sold.",
    );
  }

  for (const holding of input.holdings) {
    const instrumentKey = canonicalInstrumentKey(holding.assetKind, holding.symbol);
    if (!Number.isSafeInteger(holding.unitPriceCents) || holding.unitPriceCents < 0) {
      throw new FinanceError(
        "bad_price",
        `Holding ${holding.id} has a price that is not a non-negative integer.`,
      );
    }
    const totalTicks = parseQuantity(holding.units);
    let lotTicks = 0n;
    for (const lot of holding.lots) {
      if (seenLots.has(lot.id)) {
        throw new FinanceError("duplicate_lot", `Lot ${lot.id} appears more than once.`);
      }
      seenLots.add(lot.id);
      lotTicks += parseQuantity(lot.quantity);
      if (!Number.isSafeInteger(lot.remainingCostBasisCents) || lot.remainingCostBasisCents < 0) {
        throw new FinanceError(
          "bad_price",
          `Lot ${lot.id} has a basis that is not a non-negative integer.`,
        );
      }
    }
    if (lotTicks !== totalTicks) {
      throw new FinanceError(
        "inconsistent_lots",
        `Holding ${holding.id} units ${holding.units} do not match the sum of its lots.`,
      );
    }
    const resolved = resolvePrice(
      holding,
      instrumentKey,
      observations,
      input.staleHaircutRatio ?? 0,
    );
    if (resolved.status === "stale") sawStale = true;
    if (resolved.priceCents === null) sawMissing = true;
    else sawPriced = true;
    const mark =
      resolved.priceCents === null ? null : proceedsForQuantity(totalTicks, resolved.priceCents);
    if (
      mark !== null &&
      Number.isSafeInteger(holding.estimatedMarketValueCents) &&
      Math.abs(holding.estimatedMarketValueCents - mark) > 1
    ) {
      warnings.push(
        `mark_differs_from_units: Holding ${holding.id} estimated market value differs from units times the fixture price. The unit price is used.`,
      );
    }
    const row = restrictionByHolding.get(holding.id);
    const pledge = pledges.get(holding.id);
    const pledgedTicks = reservedPledgeTicks(holding, pledge);
    if (pledgedTicks > totalTicks) {
      throw new FinanceError(
        "overlapping_pledge",
        `Holding ${holding.id} pledges more units than it holds.`,
      );
    }
    let excludedReason = policyBlockReason(row, instrumentKey);
    const pledgedWithoutBreakdown =
      (holding.collateralPledged && !pledge) || pledge?.blocked === true;
    const knownBreakdown = pledge !== undefined && !pledge.blocked;
    if (excludedReason === null && resolved.priceCents === null) {
      excludedReason = "NO_USABLE_PRICE";
    } else if (excludedReason === null && pledgedWithoutBreakdown) {
      excludedReason = "PLEDGED_NO_BREAKDOWN";
    }
    if (knownBreakdown) breakdownHoldings.add(holding.id);
    if (excludedReason) {
      excluded.push({ instrumentKey, holdingId: holding.id, reasonCode: excludedReason });
    } else if (resolved.priceCents !== null) {
      let pledgeLeft = pledgedTicks;
      const ordered = [...holding.lots].sort((left, right) =>
        left.acquiredOn === right.acquiredOn
          ? left.id < right.id
            ? -1
            : 1
          : left.acquiredOn < right.acquiredOn
            ? -1
            : 1,
      );
      for (const lot of ordered) {
        const have = parseQuantity(lot.quantity);
        const pledgedHere = pledgeLeft < have ? pledgeLeft : have;
        pledgeLeft -= pledgedHere;
        const available = have - pledgedHere;
        if (available <= 0n) continue;
        const acquired = parseDay(lot.acquiredOn, `lot ${lot.id} acquiredOn`);
        const longTerm = calendarDaysBetween(acquired, tradeDate) > LONG_TERM_HOLDING_DAYS;
        pending.push({
          holdingId: holding.id,
          quantity: formatQuantity(available),
          basisCents: Number(lot.remainingCostBasisCents),
          unitPriceCents: resolved.priceCents,
          marketValueCents: proceedsForQuantity(available, resolved.priceCents),
          lotId: lot.id,
          accountId: holding.accountId,
          instrumentKey,
          symbol: holding.symbol,
          assetKind: holding.assetKind,
          acquiredOn: acquired,
          taxLot: lot,
          basisKnown: !unavailableBasis.has(lot.id),
          longTerm,
          spreadBps: spreadFor(input, instrumentKey, holding.symbol),
          fixedFeeCents: input.executionAssumptions.fixedFeeCents,
          taxRate: longTerm ? context.longRate : context.shortRate,
          priceSource: resolved.source,
        });
      }
    }
    holdings.push({
      holdingId: holding.id,
      accountId: holding.accountId,
      symbol: holding.symbol,
      instrumentKey,
      assetKind: holding.assetKind,
      unitPriceCents: resolved.priceCents ?? 0,
      totalTicks,
      markCents: mark,
      priceStatus: resolved.status === "priced" ? "scenario" : resolved.status,
      priceSource: resolved.source,
      excludedReason,
      seriesCloses: resolved.closes,
      seriesDates: resolved.dates,
      lots: [],
    });
  }

  attachPolicyCaps(holdings, pending, input.restrictions, breakdownHoldings, excluded);

  const marks = holdings
    .filter((row) => row.markCents !== null)
    .map((row) => ({ instrumentKey: row.instrumentKey, markCents: row.markCents ?? 0 }));
  const concentration = herfindahlIndex(marks);
  const evidence: BuiltBook["evidence"] = !sawPriced
    ? "unavailable"
    : sawMissing || sawStale
      ? "partial"
      : "scenario_only";
  const vol = volatilities(holdings);
  if (vol.reason === "mixed_equity_crypto_calendar") {
    warnings.push(
      "mixed_equity_crypto_calendar: Equity uses sqrt(252) and crypto uses sqrt(365), so no combined volatility is published.",
    );
  }
  const summaries: LiquidationHoldingSummary[] = holdings.map((row) => {
    const asset = vol.perAsset.find((item) => item.instrumentKey === row.instrumentKey);
    return {
      holdingId: row.holdingId,
      symbol: row.symbol,
      instrumentKey: row.instrumentKey,
      markCents: row.markCents,
      provenance: "fixture",
      priceStatus: row.priceStatus,
      annualizedVolatility: asset?.annualizedVolatility ?? null,
      volatilityFactor: asset?.factor ?? null,
      excludedReason: row.excludedReason,
    };
  });
  return {
    holdings,
    lots: holdings
      .flatMap((row) => row.lots)
      .sort((left, right) => (left.lotId < right.lotId ? -1 : 1)),
    excluded: excluded.sort((left, right) =>
      left.instrumentKey === right.instrumentKey
        ? left.holdingId < right.holdingId
          ? -1
          : 1
        : left.instrumentKey < right.instrumentKey
          ? -1
          : 1,
    ),
    warnings,
    evidence,
    summaries,
    concentration: concentration.hhi,
  };
}

interface ResolvedPrice {
  priceCents: number | null;
  status: "priced" | "stale" | "unavailable";
  source: "scenario" | "manual_demo" | "holding_mark";
  closes: number[] | null;
  dates: string[] | null;
}

/**
 * @param observations - Caller-supplied fixture rows.
 * @returns The latest row per instrument key.
 * @throws FinanceError `bad_price` when a row is not fixture-sourced or its price is invalid.
 * Side effects: none.
 */
function indexObservations(
  observations: readonly LiquidationMarketObservation[],
): Map<string, LiquidationMarketObservation> {
  const sorted = observations
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      if (left.row.observedAt === right.row.observedAt) return left.index - right.index;
      return left.row.observedAt < right.row.observedAt ? -1 : 1;
    });
  const map = new Map<string, LiquidationMarketObservation>();
  for (const { row } of sorted) {
    if (row.provenance !== "fixture") {
      throw new FinanceError(
        "live_price_refused",
        "Liquidation sale prices must use provenance fixture.",
      );
    }
    if (row.source !== "scenario" && row.source !== "manual_demo") {
      throw new FinanceError(
        "live_price_refused",
        "A fixture sale price cannot use a live market source.",
      );
    }
    if (row.historySource === "alpaca" && row.historyProvenance !== "live") {
      throw new FinanceError("live_price_refused", "Scenario history cannot use an Alpaca source.");
    }
    if (row.historyProvenance === "live" && row.historySource !== "alpaca") {
      throw new FinanceError("live_price_refused", "Live history must use the Alpaca source.");
    }
    if (
      row.historyProvenance === "live" &&
      (!row.dailyClosesCents || row.dailyClosesCents.length === 0)
    ) {
      throw new FinanceError("live_price_refused", "Live history requires observed closes.");
    }
    if (row.currency !== "USD") {
      throw new FinanceError("bad_price", "Observation currency must be USD.");
    }
    if (!Number.isSafeInteger(row.priceCents) || row.priceCents < 0) {
      throw new FinanceError(
        "bad_price",
        "Observation price must be a non-negative integer number of cents.",
      );
    }
    map.set(row.instrumentKey.toUpperCase(), row);
  }
  return map;
}

/**
 * @param holding - Position being priced.
 * @param instrumentKey - Canonical key.
 * @param observations - Indexed fixture rows.
 * @param haircut - Stale-price haircut in decimal form.
 * @returns A unit price, or null when nothing usable exists.
 * Side effects: none.
 */
function resolvePrice(
  holding: Holding,
  instrumentKey: string,
  observations: ReadonlyMap<string, LiquidationMarketObservation>,
  haircut: number,
): ResolvedPrice {
  const observation = observations.get(instrumentKey.toUpperCase());
  if (observation && observation.status !== "unavailable" && observation.priceCents > 0) {
    const haircutPrice =
      observation.status === "stale" && haircut > 0
        ? applyRatioFloor(observation.priceCents, 1 - haircut)
        : observation.priceCents;
    return {
      priceCents: haircutPrice > 0 ? haircutPrice : null,
      status: observation.status === "stale" ? "stale" : "priced",
      source: observation.source,
      closes: observation.dailyClosesCents ? [...observation.dailyClosesCents] : null,
      dates: observation.dailyClosesDates ? [...observation.dailyClosesDates] : null,
    };
  }
  if (holding.unitPriceCents > 0 && holding.observation.verification !== "unavailable") {
    return {
      priceCents: holding.unitPriceCents,
      status: "priced",
      source: "holding_mark",
      closes: null,
      dates: null,
    };
  }
  return {
    priceCents: null,
    status: "unavailable",
    source: "holding_mark",
    closes: null,
    dates: null,
  };
}

interface PledgeUse {
  blocked: boolean;
  ticks: bigint;
}

/**
 * @param pledges - Caller breakdowns.
 * @returns One row per holding.
 * @throws FinanceError `duplicate_lot` when a holding is listed twice. The code is `duplicate_pledge`.
 * Side effects: none.
 */
function indexPledges(pledges: readonly LiquidationPledge[]): Map<string, PledgeUse> {
  const map = new Map<string, PledgeUse>();
  for (const pledge of pledges) {
    if (map.has(pledge.holdingId)) {
      throw new FinanceError(
        "duplicate_pledge",
        `Holding ${pledge.holdingId} has two pledge rows.`,
      );
    }
    if (pledge.pledgedUnits === undefined) {
      map.set(pledge.holdingId, { blocked: true, ticks: 0n });
      continue;
    }
    map.set(pledge.holdingId, { blocked: false, ticks: parseQuantity(pledge.pledgedUnits) });
  }
  return map;
}

/**
 * @param holding - Position.
 * @param pledge - Breakdown, when the caller sent one.
 * @returns Ticks that cannot be sold. The whole position is blocked separately.
 * @throws FinanceError `overlapping_pledge` when pledged units exceed the position.
 * Side effects: none.
 */
function reservedPledgeTicks(holding: Holding, pledge: PledgeUse | undefined): bigint {
  if (holding.collateralPledged && (!pledge || pledge.blocked)) {
    return 0n;
  }
  const ticks = pledge && !pledge.blocked ? pledge.ticks : 0n;
  const total = parseQuantity(holding.units);
  if (ticks > total) {
    throw new FinanceError(
      "overlapping_pledge",
      `Holding ${holding.id} pledges more units than it holds.`,
    );
  }
  return ticks;
}

/** A lot after the pledge reservation and before `applyHoldingCaps`. */
interface PendingLot extends CappableLot {
  lotId: string;
  accountId: string;
  instrumentKey: string;
  symbol: string;
  assetKind: HoldingKind;
  acquiredOn: IsoDate;
  taxLot: TaxLot;
  basisKnown: boolean;
  longTerm: boolean;
  spreadBps: number;
  fixedFeeCents: number;
  taxRate: number;
  priceSource: "scenario" | "manual_demo" | "holding_mark";
}

/**
 * Hard block already present on a merged restriction row.
 * A pledged holding with no confirmed policy is not blocked here. The pledge
 * breakdown handles that case, and `applyHoldingCaps` still applies a real rule.
 *
 * @param row - Merged row. Missing means the caller did not cover this holding.
 * @param instrumentKey - Canonical key for the holding.
 * @returns A reason code, or null when the holding may still be capped.
 * Side effects: none.
 */
function policyBlockReason(
  row: HoldingSaleRestriction | undefined,
  instrumentKey: string,
): string | null {
  if (!row || row.instrumentKey !== instrumentKey) return "POLICY_AMBIGUOUS_ASSET";
  if (row.reasonCodes.includes("POLICY_AMBIGUOUS_ASSET")) return "POLICY_AMBIGUOUS_ASSET";
  if (row.maxUnitsSellable === null || row.groupMaxUnitsSellable === null) {
    return row.reasonCodes[0] ?? "POLICY_ASSET_PROTECTED";
  }
  if (row.rule === "never_sell") return "POLICY_ASSET_PROTECTED";
  if (row.maxUnitsSellable === "0" && row.policyIds.length > 0) {
    return row.rule === "min_units_held" ? "POLICY_MIN_HOLDING" : "POLICY_ASSET_PROTECTED";
  }
  return null;
}

/**
 * Shrinks pledge-adjusted lots with `applyHoldingCaps` and writes them back.
 * A known pledge on a holding that has no confirmed policy would otherwise be
 * a zero unencumbered cap. That cap is replaced with the unpledged remainder.
 * A confirmed rule is left as merged.
 *
 * @param holdings - Book rows. `lots` is filled in. `excludedReason` may be set.
 * @param pending - Lots that survived the pledge reservation.
 * @param restrictions - Caller-supplied merged caps.
 * @param breakdownHoldings - Holdings with a numeric `pledgedUnits`.
 * @param excluded - Exclusion list. New rows are appended.
 * Side effects: none. Mutates the `holdings` and `excluded` arrays that this function owns.
 */
function attachPolicyCaps(
  holdings: BookHolding[],
  pending: readonly PendingLot[],
  restrictions: EffectiveAssetRestrictions,
  breakdownHoldings: ReadonlySet<string>,
  excluded: BuiltBook["excluded"],
): void {
  const unpledged = new Map<string, bigint>();
  for (const lot of pending) {
    unpledged.set(
      lot.holdingId,
      (unpledged.get(lot.holdingId) ?? 0n) + parseQuantity(lot.quantity),
    );
  }
  const adjusted: EffectiveAssetRestrictions = {
    ...restrictions,
    holdings: restrictions.holdings.map((row) => {
      if (
        !breakdownHoldings.has(row.holdingId) ||
        !row.alreadyPledged ||
        row.rule !== "none" ||
        row.policyIds.length > 0
      ) {
        return row;
      }
      const text = formatQuantity(unpledged.get(row.holdingId) ?? 0n);
      return { ...row, unitsHeld: text, maxUnitsSellable: text, groupMaxUnitsSellable: text };
    }),
  };
  const newestFirst = [...pending].sort((left, right) => {
    if (left.acquiredOn !== right.acquiredOn) return left.acquiredOn < right.acquiredOn ? 1 : -1;
    return left.lotId < right.lotId ? 1 : left.lotId > right.lotId ? -1 : 0;
  });
  const capped = applyHoldingCaps(newestFirst, adjusted);
  const byHolding = new Map<string, typeof capped>();
  for (const lot of capped) {
    const list = byHolding.get(lot.holdingId) ?? [];
    list.push(lot);
    byHolding.set(lot.holdingId, list);
  }
  const byId = new Map(adjusted.holdings.map((row) => [row.holdingId, row]));
  for (const holding of holdings) {
    if (holding.excludedReason) continue;
    const row = byId.get(holding.holdingId);
    const lots = byHolding.get(holding.holdingId) ?? [];
    if (lots.length === 0) {
      const reason =
        row?.rule === "min_units_held"
          ? "POLICY_MIN_HOLDING"
          : row?.rule === "never_sell"
            ? "POLICY_ASSET_PROTECTED"
            : unpledged.has(holding.holdingId)
              ? "POLICY_MIN_HOLDING"
              : "PLEDGED_UNITS_RESERVED";
      holding.excludedReason = reason;
      excluded.push({
        instrumentKey: holding.instrumentKey,
        holdingId: holding.holdingId,
        reasonCode: reason,
      });
      continue;
    }
    const soft = policySoft(row);
    holding.lots = lots.map((lot) => ({
      holdingId: lot.holdingId,
      accountId: lot.accountId,
      instrumentKey: lot.instrumentKey,
      symbol: lot.symbol,
      assetKind: lot.assetKind,
      lotId: lot.lotId,
      acquiredOn: lot.acquiredOn,
      availableTicks: parseQuantity(lot.quantity),
      taxLot: lot.taxLot,
      unitPriceCents: lot.unitPriceCents,
      basisKnown: lot.basisKnown,
      longTerm: lot.longTerm,
      spreadBps: lot.spreadBps,
      fixedFeeCents: lot.fixedFeeCents,
      taxRate: lot.taxRate,
      priceSource: lot.priceSource,
      soft,
    }));
  }
}

/**
 * @param row - Merged restriction. Soft flags do not block a sale.
 * @returns Warning codes copied onto every lot of the holding.
 * Side effects: none.
 */
function policySoft(row: HoldingSaleRestriction | undefined): string[] {
  if (!row) return [];
  const soft: string[] = [];
  if (row.avoidSelling) soft.push("POLICY_AVOID_SELLING");
  if (row.approvalRequired) soft.push("POLICY_APPROVAL_REQUIRED");
  return soft;
}

/**
 * @param input - Spread map.
 * @param instrumentKey - Canonical key.
 * @param symbol - Fixture symbol.
 * @returns Basis points, or 0 when neither key is present.
 * Side effects: none.
 */
function spreadFor(input: RankLiquidationInput, instrumentKey: string, symbol: string): number {
  const map = input.executionAssumptions.spreadBpsByInstrument;
  if (!map) return 0;
  return map[instrumentKey] ?? map[symbol] ?? map[symbol.toUpperCase()] ?? 0;
}

/**
 * @param holdings - Priced book.
 * @returns Portfolio volatility using only holdings that still have a mark.
 * Side effects: none.
 */
function volatilities(holdings: readonly BookHolding[]) {
  const series: CloseSeries[] = [];
  for (const holding of holdings) {
    if (!holding.seriesCloses || holding.markCents === null) continue;
    series.push({
      instrumentKey: holding.instrumentKey,
      assetKind: holding.assetKind,
      closes: holding.seriesCloses,
      ...(holding.seriesDates ? { dates: holding.seriesDates } : {}),
      weightCents: holding.markCents,
    });
  }
  if (series.length === 0) {
    return { annualized: null, reason: "no_history", perAsset: [] as const };
  }
  return portfolioAnnualizedVolatility(series);
}

/**
 * @param slices - Proposed quantities.
 * @returns One slice per lot, drops zeros, sorted by lot id.
 * Side effects: none.
 */
function mergeSlices(slices: readonly Slice[]): Slice[] {
  const ticks = new Map<string, Slice>();
  for (const slice of slices) {
    if (slice.ticks <= 0n) continue;
    const prior = ticks.get(slice.lot.lotId);
    const next = (prior?.ticks ?? 0n) + slice.ticks;
    const capped = next > slice.lot.availableTicks ? slice.lot.availableTicks : next;
    ticks.set(slice.lot.lotId, { lot: slice.lot, ticks: capped });
  }
  return [...ticks.values()].sort((left, right) => (left.lot.lotId < right.lot.lotId ? -1 : 1));
}

/**
 * @param slices - Lot quantities.
 * @returns A stable id. The objective is not included.
 * Side effects: none.
 */
function signature(slices: readonly Slice[]): string {
  return slices.map((slice) => `${slice.lot.lotId}@${formatQuantity(slice.ticks)}`).join("+");
}

/**
 * @param context - Rates and the cash need.
 * @param order - Lots to consume first.
 * @param target - Net cents still required.
 * @returns The greedy bundle. Unknown-basis lots are skipped.
 * Side effects: none.
 */
function greedy(context: PricingContext, order: readonly PricedLot[], target: number): Slice[] {
  let slices: Slice[] = [];
  for (const lot of order) {
    const current = netOf(context, slices);
    if (current !== null && current >= target) break;
    const ticks = bestTicks(context, slices, lot, target);
    if (ticks > 0n) slices = withTicks(slices, lot, ticks);
  }
  return slices;
}

/**
 * @param slices - Current bundle.
 * @param lot - Lot to resize.
 * @param ticks - Replacement quantity, not an increment.
 * @returns A new slice list.
 * Side effects: none.
 */
function withTicks(slices: readonly Slice[], lot: PricedLot, ticks: bigint): Slice[] {
  const next = slices.filter((slice) => slice.lot.lotId !== lot.lotId);
  if (ticks > 0n) next.push({ lot, ticks });
  return next;
}

/**
 * Smallest quantity of `lot` that lifts the bundle to `target`, or the full
 * available quantity when the lot helps but cannot finish.
 *
 * @param context - Tax assumptions.
 * @param slices - Bundle before this lot is resized.
 * @param lot - Lot to size. Unknown basis returns 0.
 * @param target - Net cents required.
 * @returns Ticks to place on the lot.
 * Side effects: none.
 */
function bestTicks(
  context: PricingContext,
  slices: readonly Slice[],
  lot: PricedLot,
  target: number,
): bigint {
  if (!lot.basisKnown || lot.availableTicks <= 0n) return 0n;
  const base = netOf(context, slices);
  if (base === null || base >= target) return 0n;
  const maxNet = netOf(context, withTicks(slices, lot, lot.availableTicks));
  if (maxNet === null || maxNet <= base) return 0n;
  if (maxNet < target) return lot.availableTicks;
  let low = 1n;
  let high = lot.availableTicks;
  let best = lot.availableTicks;
  while (low <= high) {
    const mid = (low + high) / 2n;
    const net = netOf(context, withTicks(slices, lot, mid));
    if (net !== null && net >= target) {
      best = mid;
      high = mid - 1n;
    } else {
      low = mid + 1n;
    }
  }
  return best;
}

/**
 * @param context - Tax assumptions.
 * @param slices - Bundle.
 * @returns Net cents, 0 for an empty bundle, or null when any leg's tax is unknown.
 * Side effects: none.
 */
function netOf(context: PricingContext, slices: readonly Slice[]): number | null {
  if (slices.length === 0) return 0;
  const drafts = priceSlices(context, slices);
  if (drafts.some((draft) => draft.leg.estimatedNetProceedsCents === null)) return null;
  return drafts.reduce((sum, draft) => sum + (draft.leg.estimatedNetProceedsCents ?? 0), 0);
}

/**
 * @param lots - Sellable lots.
 * @param mode - Sort key.
 * @returns A new array.
 * Side effects: none.
 */
function sortLots(lots: readonly PricedLot[], mode: "tax" | "largest" | "smallest"): PricedLot[] {
  const copy = [...lots];
  copy.sort((left, right) => {
    if (mode === "tax") {
      const taxDelta = taxRatio(left) - taxRatio(right);
      if (taxDelta !== 0) return taxDelta;
    } else {
      const markDelta = Number(markOf(left) - markOf(right));
      if (markDelta !== 0) return mode === "largest" ? -markDelta : markDelta;
    }
    return left.lotId < right.lotId ? -1 : 1;
  });
  return copy;
}

/**
 * @param lot - Priced lot.
 * @returns Illustrative tax per dollar of gross on a full sale. Unknown basis sorts last.
 * Side effects: none.
 */
function taxRatio(lot: PricedLot): number {
  if (!lot.basisKnown) return Number.POSITIVE_INFINITY;
  const gross = proceedsForQuantity(lot.availableTicks, lot.unitPriceCents);
  if (gross <= 0) return Number.POSITIVE_INFINITY;
  const sale = planSpecificLotSale(
    lot.taxLot,
    formatQuantity(lot.availableTicks),
    cents(lot.unitPriceCents),
  );
  const tax = sale.estimatedGainCents > 0 ? sale.estimatedGainCents * lot.taxRate : 0;
  return tax / gross;
}

/**
 * @param lot - Priced lot.
 * @returns Available mark in cents as a bigint.
 * Side effects: none.
 */
function markOf(lot: PricedLot): bigint {
  return BigInt(proceedsForQuantity(lot.availableTicks, lot.unitPriceCents));
}

/**
 * Sells the same fraction of every sellable lot. The fraction is the smallest
 * millionth that meets the net need, then one top-up pass on the lowest-tax lots.
 *
 * @param context - Tax assumptions.
 * @param lots - Sellable lots.
 * @param target - Net cents required.
 * @returns The proportional bundle, or an empty list when nothing is sellable.
 * Side effects: none.
 */
function proportional(
  context: PricingContext,
  lots: readonly PricedLot[],
  target: number,
): Slice[] {
  const known = lots.filter((lot) => lot.basisKnown && lot.availableTicks > 0n);
  if (known.length === 0) return [];
  let low = 0;
  let high = 1_000_000;
  let best = 1_000_000;
  const at = (fraction: number): Slice[] =>
    known
      .map((lot) => ({
        lot,
        ticks: (lot.availableTicks * BigInt(fraction)) / 1_000_000n,
      }))
      .filter((slice) => slice.ticks > 0n);
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const net = netOf(context, at(mid));
    if (net !== null && net >= target) {
      best = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return topUp(context, at(best), known, target);
}

/**
 * @param context - Tax assumptions.
 * @param slices - Starting bundle.
 * @param lots - Lots that may grow.
 * @param target - Net cents required.
 * @returns The bundle after lowest-tax lots are increased.
 * Side effects: none.
 */
function topUp(
  context: PricingContext,
  slices: Slice[],
  lots: readonly PricedLot[],
  target: number,
): Slice[] {
  let current = slices;
  for (const lot of sortLots(lots, "tax")) {
    const net = netOf(context, current);
    if (net !== null && net >= target) break;
    const ticks = bestTicks(context, current, lot, target);
    if (ticks > 0n) current = withTicks(current, lot, ticks);
  }
  return current;
}

/**
 * @param holdings - Book.
 * @returns Pairs among the four largest priced holdings, stable by id.
 * Side effects: none.
 */
function splitPairs(holdings: readonly BookHolding[]): [BookHolding, BookHolding][] {
  const ranked = holdings
    .filter((row) => row.lots.length > 0 && row.markCents !== null)
    .sort(
      (left, right) =>
        (right.markCents ?? 0) - (left.markCents ?? 0) ||
        (left.holdingId < right.holdingId ? -1 : 1),
    )
    .slice(0, 4);
  const pairs: [BookHolding, BookHolding][] = [];
  for (let left = 0; left < ranked.length; left += 1) {
    for (let right = left + 1; right < ranked.length; right += 1) {
      const first = ranked[left];
      const second = ranked[right];
      if (first && second) pairs.push([first, second]);
    }
  }
  return pairs;
}

/**
 * Raises about half the net need from each of two holdings.
 *
 * @param context - Tax assumptions.
 * @param left - First holding.
 * @param right - Second holding.
 * @param target - Net cents required.
 * @returns The split bundle.
 * Side effects: none.
 */
function splitHalf(
  context: PricingContext,
  left: BookHolding,
  right: BookHolding,
  target: number,
): Slice[] {
  const firstTarget = Math.floor(target / 2);
  const first = greedy(context, left.lots, firstTarget);
  const raised = netOf(context, first) ?? 0;
  const second = greedy(context, right.lots, target - Math.max(0, raised));
  return [...first, ...second];
}

/**
 * @param context - Rates, dates, and lines.
 * @param book - Pre-sale book.
 * @param slices - Chosen quantities.
 * @param id - Stable bundle id.
 * @returns A candidate with settlement, pledge, tax, and score fields filled in.
 * Side effects: none.
 */
function realize(
  context: PricingContext,
  book: BuiltBook,
  slices: readonly Slice[],
  id: string,
): LiquidationCandidate {
  const drafts = priceSlices(context, slices);
  const legs = drafts.map((draft) => draft.leg);
  const net = drafts.some((draft) => draft.leg.estimatedNetProceedsCents === null)
    ? null
    : drafts.reduce((sum, draft) => sum + (draft.leg.estimatedNetProceedsCents ?? 0), 0);
  const taxKnown = drafts.every((draft) => draft.tax !== null);
  const immediateCashCostCents = taxKnown
    ? drafts.reduce(
        (sum, draft) => sum + draft.leg.estimatedFeesAndSlippageCents + (draft.tax ?? 0),
        0,
      )
    : null;
  const soldTicks = new Map<string, bigint>();
  for (const slice of slices) {
    soldTicks.set(slice.lot.holdingId, (soldTicks.get(slice.lot.holdingId) ?? 0n) + slice.ticks);
  }
  const beforeMarks = book.holdings
    .filter((row) => row.markCents !== null)
    .map((row) => ({ instrumentKey: row.instrumentKey, markCents: row.markCents ?? 0 }));
  const afterMarks = book.holdings
    .filter((row) => row.markCents !== null)
    .map((row) => {
      const remaining = row.totalTicks - (soldTicks.get(row.holdingId) ?? 0n);
      const mark =
        row.unitPriceCents > 0
          ? proceedsForQuantity(remaining < 0n ? 0n : remaining, row.unitPriceCents)
          : 0;
      return { instrumentKey: row.instrumentKey, markCents: mark };
    });
  const before = herfindahlIndex(beforeMarks);
  const after = herfindahlIndex(afterMarks);
  const beforeVol = volatilityFor(book, soldTicks, false);
  const afterVol = volatilityFor(book, soldTicks, true);
  const hard: string[] = [];
  if (legs.some((leg) => leg.settleOn > context.deadline)) hard.push("SETTLEMENT_AFTER_DEADLINE");
  const collateralChecks = collateralAfterSale(context, book, soldTicks);
  if (collateralChecks.some((check) => check.shortfall)) hard.push("COLLATERAL_SHORTFALL");
  const soft = [...new Set(drafts.flatMap((draft) => draft.soft))];
  for (const draft of drafts) {
    if (draft.gain !== null && draft.gain < 0 && draft.leg.instrumentKey.startsWith("CRYPTO:")) {
      soft.push("crypto_tax_treatment_unverified");
    } else if (draft.gain !== null && draft.gain < 0) {
      soft.push("wash_sale_review");
    }
  }
  const validation = validateSaleLegs(
    legs.map((leg) => ({
      holdingId: leg.holdingId,
      instrumentKey: leg.instrumentKey,
      lotId: leg.lotId,
      unitsToSell: leg.unitsToSell,
    })),
    context.input.holdings,
    context.input.policies,
  );
  for (const violation of validation.violations) {
    if (!hard.includes(violation.code)) hard.push(violation.code);
  }
  for (const warning of validation.warnings) soft.push(warning.code);
  const softUnique = [...new Set(soft)].sort();
  const concentrationDelta =
    before.hhi === null || after.hhi === null ? null : round6(after.hhi - before.hhi);
  const volatilityDelta =
    beforeVol.annualized === null || afterVol.annualized === null
      ? null
      : round8(afterVol.annualized - beforeVol.annualized);
  const balanced = balancedScore(
    immediateCashCostCents,
    after.hhi,
    afterVol.annualized,
    context.need,
  );
  const fundingShortfallCents = net === null ? context.need : Math.max(0, context.need - net);
  const extraCashCents = net !== null && net > context.need ? net - context.need : 0;
  const feasible = hard.length === 0 && net !== null && fundingShortfallCents === 0;
  return {
    id,
    planSnapshotVersion: context.input.snapshotVersion,
    cashNeedCents: context.need,
    legs,
    estimatedNetProceedsCents: net,
    fundingShortfallCents,
    extraCashCents,
    concentrationBefore: before.hhi,
    concentrationAfter: after.hhi,
    annualizedVolatilityBefore: beforeVol.annualized,
    annualizedVolatilityAfter: afterVol.annualized,
    marketEvidenceStatus: book.evidence,
    hardConstraintViolations: hard,
    softPolicyWarnings: softUnique,
    scoreExplanation: explain(context, legs, {
      immediateCashCostCents,
      concentrationBefore: before.hhi,
      concentrationAfter: after.hhi,
      volatilityReason: afterVol.reason,
      balanced,
      fundingShortfallCents,
      extraCashCents,
      hard,
      soft: softUnique,
      feasible,
    }),
    strategyType: context.input.objective,
    scoreComponents: {
      immediateCashCostCents,
      concentrationDelta,
      volatilityDelta,
      balancedScore: balanced.score,
      balancedWeights: balanced.weights,
    },
    collateralChecks,
    feasible,
    simulated: true,
  };
}

/**
 * @param context - Rates and settlement lags.
 * @param slices - Quantities.
 * @returns Priced legs. Tax is adjusted when loss offset is explicitly on.
 * Side effects: none.
 */
function priceSlices(context: PricingContext, slices: readonly Slice[]): LegDraft[] {
  const drafts: LegDraft[] = slices.map((slice) => draftLeg(context, slice));
  if (!context.lossOffset) return drafts;
  if (drafts.some((draft) => draft.gain === null)) return drafts;
  for (const longTerm of [true, false]) {
    const bucket = drafts.filter((draft) => draft.leg.longTerm === longTerm);
    const gains = bucket.map((draft) => draft.gain ?? 0);
    const sum = gains.reduce((total, gain) => total + gain, 0);
    const rate = longTerm ? context.longRate : context.shortRate;
    const bucketTax = sum > 0 ? applyRatio(sum, rate) : 0;
    const weights = gains.map((gain) => (gain > 0 ? gain : 0));
    const shares =
      bucketTax === 0 || weights.every((weight) => weight === 0)
        ? weights.map(() => 0)
        : allocateCents(cents(bucketTax), weights).map((share) => Number(share));
    bucket.forEach((draft, index) => {
      const tax = shares[index] ?? 0;
      draft.tax = tax;
      draft.leg = {
        ...draft.leg,
        estimatedImmediateTaxCashCents: tax,
        estimatedNetProceedsCents:
          draft.leg.estimatedGrossCents - draft.leg.estimatedFeesAndSlippageCents - tax,
      };
    });
  }
  return drafts;
}

/**
 * @param context - Rates and dates.
 * @param slice - One lot quantity.
 * @returns A leg before cross-lot loss offset.
 * Side effects: none.
 */
function draftLeg(context: PricingContext, slice: Slice): LegDraft {
  const { lot, ticks } = slice;
  const gross = proceedsForQuantity(ticks, lot.unitPriceCents);
  const fees =
    lot.fixedFeeCents + (lot.spreadBps === 0 ? 0 : applyRatio(gross, lot.spreadBps / 10_000));
  const settleOn =
    lot.assetKind === "crypto"
      ? addCalendarDays(context.tradeDate, context.input.executionAssumptions.cryptoAccessDays)
      : addBusinessDays(
          context.tradeDate,
          context.input.executionAssumptions.equitySettlementBusinessDays,
        );
  if (!lot.basisKnown) {
    return {
      gain: null,
      tax: null,
      soft: [...lot.soft],
      leg: {
        holdingId: lot.holdingId,
        instrumentKey: lot.instrumentKey,
        symbol: lot.symbol,
        lotId: lot.lotId,
        unitsToSell: formatQuantity(ticks),
        estimatedUnitPriceCents: lot.unitPriceCents,
        estimatedGrossCents: gross,
        estimatedFeesAndSlippageCents: fees,
        estimatedRealizedGainCents: null,
        estimatedImmediateTaxCashCents: null,
        estimatedNetProceedsCents: null,
        settleOn,
        longTerm: null,
        priceProvenance: "fixture",
        priceSource: lot.priceSource,
      },
    };
  }
  const sale = planSpecificLotSale(lot.taxLot, formatQuantity(ticks), cents(lot.unitPriceCents));
  const gain = sale.estimatedGainCents;
  const rate = lot.longTerm ? context.longRate : context.shortRate;
  const tax = !context.lossOffset
    ? gain > 0
      ? applyRatio(gain, rate)
      : 0
    : gain > 0
      ? applyRatio(gain, rate)
      : 0;
  return {
    gain,
    tax,
    soft: [...lot.soft],
    leg: {
      holdingId: lot.holdingId,
      instrumentKey: lot.instrumentKey,
      symbol: lot.symbol,
      lotId: lot.lotId,
      unitsToSell: formatQuantity(ticks),
      estimatedUnitPriceCents: lot.unitPriceCents,
      estimatedGrossCents: gross,
      estimatedFeesAndSlippageCents: fees,
      estimatedRealizedGainCents: gain,
      estimatedImmediateTaxCashCents: tax,
      estimatedNetProceedsCents: gross - fees - tax,
      settleOn,
      longTerm: lot.longTerm,
      priceProvenance: "fixture",
      priceSource: lot.priceSource,
    },
  };
}

/**
 * @param book - Closes live on the holdings.
 * @param soldTicks - Quantity removed from each holding.
 * @param after - When true, weights use the remaining marks.
 * @returns Combined volatility for the weighted book.
 * Side effects: none.
 */
function volatilityFor(
  book: BuiltBook,
  soldTicks: ReadonlyMap<string, bigint>,
  after: boolean,
): { annualized: number | null; reason: string | null } {
  const series: CloseSeries[] = [];
  for (const holding of book.holdings) {
    if (!holding.seriesCloses || holding.unitPriceCents <= 0) continue;
    const remaining = after
      ? holding.totalTicks - (soldTicks.get(holding.holdingId) ?? 0n)
      : holding.totalTicks;
    const weight = proceedsForQuantity(remaining < 0n ? 0n : remaining, holding.unitPriceCents);
    if (weight <= 0) continue;
    series.push({
      instrumentKey: holding.instrumentKey,
      assetKind: holding.assetKind,
      closes: holding.seriesCloses,
      ...(holding.seriesDates ? { dates: holding.seriesDates } : {}),
      weightCents: weight,
    });
  }
  if (series.length === 0) return { annualized: null, reason: "no_history" };
  const result = portfolioAnnualizedVolatility(series);
  return { annualized: result.annualized, reason: result.reason };
}

/**
 * @param context - Collateral lines.
 * @param book - Marks.
 * @param soldTicks - Modeled sales.
 * @returns One check per line. Crypto is omitted from the collateral sum.
 * Side effects: none.
 */
function collateralAfterSale(
  context: PricingContext,
  book: BuiltBook,
  soldTicks: ReadonlyMap<string, bigint>,
): LiquidationCollateralCheck[] {
  const lines = context.input.collateralLines ?? [];
  return lines.map((line) => {
    if (!Number.isFinite(line.maxLtv) || line.maxLtv < 0 || line.maxLtv > 1) {
      throw new FinanceError("bad_ratio", `Line ${line.id} maxLtv must be a decimal from 0 to 1.`);
    }
    const drop = line.marketDrop ?? 0;
    if (!Number.isFinite(drop) || drop < 0 || drop > 1) {
      throw new FinanceError(
        "bad_ratio",
        `Line ${line.id} marketDrop must be a decimal from 0 to 1.`,
      );
    }
    if (!Number.isSafeInteger(line.outstandingBalanceCents) || line.outstandingBalanceCents < 0) {
      throw new FinanceError(
        "bad_price",
        `Line ${line.id} outstanding balance must be a non-negative integer.`,
      );
    }
    let raw = 0;
    for (const holdingId of line.collateralHoldingIds) {
      const holding = book.holdings.find((row) => row.holdingId === holdingId);
      if (!holding || holding.unitPriceCents <= 0) continue;
      if (holding.assetKind === "crypto") continue;
      const remaining = holding.totalTicks - (soldTicks.get(holdingId) ?? 0n);
      raw += proceedsForQuantity(remaining < 0n ? 0n : remaining, holding.unitPriceCents);
    }
    const stressed = drop > 0 ? applyRatioFloor(raw, 1 - drop) : raw;
    const capacity = applyRatioFloor(stressed, line.maxLtv);
    return {
      lineId: line.id,
      stressedCollateralCents: stressed,
      capacityCents: capacity,
      outstandingBalanceCents: line.outstandingBalanceCents,
      shortfall: line.outstandingBalanceCents > capacity,
    };
  });
}

/**
 * Balanced weights are 0.50 cost, 0.30 post-sale HHI, and 0.20 post-sale
 * volatility when all three exist. Missing volatility renormalizes the first
 * two to 0.625 and 0.375. Missing cost or HHI leaves the score null.
 *
 * @param costCents - Immediate cash cost.
 * @param hhi - Concentration after the sale.
 * @param volatility - Combined volatility after the sale.
 * @param need - Net cash need in cents.
 * @returns The score and the weights that were actually used.
 * Side effects: none.
 */
function balancedScore(
  costCents: number | null,
  hhi: number | null,
  volatility: number | null,
  need: number,
): { score: number | null; weights: LiquidationScoreComponents["balancedWeights"] } {
  if (costCents === null || hhi === null) return { score: null, weights: null };
  const costTerm = costCents / need;
  if (volatility === null) {
    const weights = { cost: 0.625, concentration: 0.375, volatility: 0 };
    return { score: round8(weights.cost * costTerm + weights.concentration * hhi), weights };
  }
  const weights = { cost: 0.5, concentration: 0.3, volatility: 0.2 };
  return {
    score: round8(
      weights.cost * costTerm + weights.concentration * hhi + weights.volatility * volatility,
    ),
    weights,
  };
}

/**
 * @param left - Candidate.
 * @param right - Candidate.
 * @param objective - Active sort.
 * @returns A negative number when `left` should rank first.
 * Side effects: none.
 */
function compareCandidates(
  left: LiquidationCandidate,
  right: LiquidationCandidate,
  objective: LiquidationObjective,
): number {
  const classDelta = feasibilityClass(left, objective) - feasibilityClass(right, objective);
  if (classDelta !== 0) return classDelta;
  const softDelta = softPenalty(left) - softPenalty(right);
  if (softDelta !== 0) return softDelta;
  const metric = metricDelta(left, right, objective);
  if (metric !== 0) return metric;
  if (left.extraCashCents !== right.extraCashCents)
    return left.extraCashCents - right.extraCashCents;
  if (left.legs.length !== right.legs.length) return left.legs.length - right.legs.length;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * @param candidate - Bundle.
 * @param objective - Active sort. Diversification can rank a known-HHI bundle ahead of an unknown tax only when both are funded, which requires known tax.
 * @returns 0 feasible, 1 unknown cost, 2 short or unknown net, 3 hard violation.
 * Side effects: none.
 */
function feasibilityClass(
  candidate: LiquidationCandidate,
  objective: LiquidationObjective,
): number {
  if (candidate.hardConstraintViolations.length > 0) return 3;
  if (!candidate.feasible) return 2;
  if (
    objective !== "preserve_diversification" &&
    candidate.scoreComponents.immediateCashCostCents === null
  ) {
    return 1;
  }
  return 0;
}

/**
 * @param candidate - Bundle.
 * @returns 1 when an avoid-selling warning is present.
 * Side effects: none.
 */
function softPenalty(candidate: LiquidationCandidate): number {
  return candidate.softPolicyWarnings.includes("POLICY_AVOID_SELLING") ? 1 : 0;
}

/**
 * @param left - Candidate.
 * @param right - Candidate.
 * @param objective - Active sort.
 * @returns Negative when `left` is better on the objective metric.
 * Side effects: none.
 */
function metricDelta(
  left: LiquidationCandidate,
  right: LiquidationCandidate,
  objective: LiquidationObjective,
): number {
  if (objective === "lowest_modeled_cost") {
    return compareNullable(
      left.scoreComponents.immediateCashCostCents,
      right.scoreComponents.immediateCashCostCents,
    );
  }
  if (objective === "preserve_diversification") {
    return compareNullable(left.concentrationAfter, right.concentrationAfter);
  }
  return compareNullable(left.scoreComponents.balancedScore, right.scoreComponents.balancedScore);
}

/**
 * @param left - Metric. Null sorts last.
 * @param right - Metric.
 * @returns The sort delta.
 * Side effects: none.
 */
function compareNullable(left: number | null, right: number | null): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}

/**
 * @param context - Objective and dates.
 * @param legs - Priced legs.
 * @param facts - Numbers already computed for the bundle.
 * @returns Sentences a person can read. They do not say the sale executed.
 * Side effects: none.
 */
function explain(
  context: PricingContext,
  legs: readonly LiquidationSaleLeg[],
  facts: {
    immediateCashCostCents: number | null;
    concentrationBefore: number | null;
    concentrationAfter: number | null;
    volatilityReason: string | null;
    balanced: { score: number | null; weights: LiquidationScoreComponents["balancedWeights"] };
    fundingShortfallCents: number;
    extraCashCents: number;
    hard: string[];
    soft: string[];
    feasible: boolean;
  },
): string[] {
  const lines = [
    `Objective ${context.input.objective}. This is a modeled comparison, not an order. Nothing is sold.`,
    "Prices are fixture marks, not live quotes.",
  ];
  const liveHistory = context.input.marketObservations.filter(
    (row) => row.historyProvenance === "live" && row.historySource === "alpaca",
  );
  if (liveHistory.length > 0) {
    const stale = liveHistory.some((row) => row.historyStatus === "stale");
    lines.push(
      stale
        ? "Historical volatility uses cached Alpaca daily closes after a failed refresh. Sale prices stay fixture marks. This is not a forecast."
        : "Historical volatility uses Alpaca daily closes. Sale prices stay fixture marks. A single-exchange feed is not the consolidated tape. This is not a forecast.",
    );
  }
  if (facts.immediateCashCostCents === null) {
    lines.push(
      "Illustrative tax is unknown because cost basis is missing. No lowest-tax claim is made.",
    );
  } else {
    lines.push(`Illustrative tax plus fees is ${facts.immediateCashCostCents} cents.`);
  }
  if (!context.lossOffset) {
    lines.push("Loss offset is off, so a modeled loss does not reduce tax cash.");
  }
  if (facts.concentrationBefore !== null && facts.concentrationAfter !== null) {
    lines.push(
      `HHI moves from ${facts.concentrationBefore.toFixed(6)} to ${facts.concentrationAfter.toFixed(6)}.`,
    );
  } else {
    lines.push("HHI is withheld because a marked book could not be formed.");
  }
  if (facts.volatilityReason === "mixed_equity_crypto_calendar") {
    lines.push(
      "Combined volatility is withheld. Equity uses sqrt(252) and crypto uses sqrt(365). Historical volatility is not a forecast.",
    );
  } else if (facts.volatilityReason) {
    lines.push(
      `Combined volatility is withheld (${facts.volatilityReason}). Historical volatility is not a forecast.`,
    );
  } else {
    lines.push(
      "Combined volatility uses the shared calendar only. It is not a forecast of future risk.",
    );
  }
  if (context.input.objective === "balanced") {
    const weights = facts.balanced.weights;
    if (weights && facts.balanced.score !== null) {
      lines.push(
        `Balanced score ${facts.balanced.score} uses weights cost ${weights.cost}, concentration ${weights.concentration}, volatility ${weights.volatility}. This is a disclosed tradeoff, not an optimal portfolio.`,
      );
    } else {
      lines.push(
        "Balanced score is withheld because cost or concentration is unknown. That is not a precise ranking.",
      );
    }
  }
  if (facts.hard.includes("SETTLEMENT_AFTER_DEADLINE")) {
    const settle = legs
      .map((leg) => leg.settleOn)
      .sort()
      .at(-1);
    lines.push(
      `Rejected: settlement ${settle ?? "unknown"} is after the cash need date ${context.deadline}. Nominal proceeds do not make this fundable.`,
    );
  }
  if (facts.hard.includes("COLLATERAL_SHORTFALL")) {
    lines.push(
      "Rejected: after this modeled sale the collateral line would not cover its outstanding balance.",
    );
  }
  if (facts.hard.some((code) => code.startsWith("POLICY_"))) {
    lines.push("Rejected: these lots do not satisfy the confirmed asset restrictions.");
  }
  if (facts.fundingShortfallCents > 0) {
    lines.push(
      `Net proceeds do not fund the need. Shortfall is ${facts.fundingShortfallCents} cents. This bundle is not treated as funded.`,
    );
  }
  if (facts.extraCashCents > 0) {
    lines.push(
      `The smallest modeled quantity still raises ${facts.extraCashCents} cents more than the need.`,
    );
  }
  if (facts.soft.includes("POLICY_AVOID_SELLING")) {
    lines.push(
      "This bundle uses a holding marked avoid selling. The preference was not satisfied.",
    );
  }
  if (facts.soft.includes("POLICY_APPROVAL_REQUIRED")) {
    lines.push("A holding still needs approval. This comparison is not an approval.");
  }
  if (facts.soft.includes("wash_sale_review")) {
    lines.push("A security loss may raise wash-sale questions. This is not a tax determination.");
  }
  if (facts.soft.includes("crypto_tax_treatment_unverified")) {
    lines.push(
      "Crypto tax treatment depends on current law. Stock wash-sale logic was not applied.",
    );
  }
  if (facts.feasible) {
    lines.push("Feasible under the supplied restrictions, settlement date, and pledge checks.");
  }
  return lines;
}

/**
 * @param value - Ratio.
 * @returns Six-decimal rounding, half away from zero.
 * Side effects: none.
 */
function round6(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1e6)) / 1e6;
}

/**
 * @param value - Ratio.
 * @returns Eight-decimal rounding, half away from zero.
 * Side effects: none.
 */
function round8(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1e8)) / 1e8;
}
