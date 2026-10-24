/**
 * @module
 * Lot-level liquidation comparison.
 *
 * The function ranks modeled sale bundles that try to raise a net cash need.
 * It does not submit orders, and it does not change `optimizeFunding`.
 * Prices come from the caller. A fixture price stays a fixture price.
 *
 * Restrictions are a local stand-in for the asset-policy type another change
 * will export. Swap `LiquidationRestriction` for that export when it lands;
 * the fields below are the subset this search reads.
 */
import type { Holding, HoldingKind, IsoDate, TaxLot } from "@/lib/contracts";
import { cents, isoDate } from "@/lib/contracts";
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
 * Sale rule applied before search.
 * `never_sell` and `min_units_held` are hard. `avoid_selling` and
 * `approval_required` stay visible and are ranked after unrestricted bundles.
 * This is the local stand-in for an `AssetPolicy` row. It has no `sessionId`
 * and it is not stored.
 */
export interface LiquidationRestriction {
  /** Canonical key such as `US_EQUITY:NVDA` or `CRYPTO:BTC/USD`. */
  instrumentKey?: string;
  /** Fixture symbol, matched without case sensitivity when `instrumentKey` is omitted. */
  symbol?: string;
  /** Limits the rule to one holding. */
  holdingId?: string;
  /** Limits the rule to one account. */
  accountId?: string;
  rule: "never_sell" | "avoid_selling" | "approval_required" | "min_units_held";
  /** Decimal units. Required when `rule` is `min_units_held`. */
  minUnitsHeld?: string;
  /** Omitted means the rule is on. */
  enabled?: boolean;
}

/**
 * Fixture price window. `provenance` is always `fixture` in this phase.
 * `source` is `scenario` or `manual_demo`. A live vendor payload is rejected.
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
  /** Fiat cents for one whole unit. */
  priceCents: number;
  /** Oldest-first closes. Omitted when history was not supplied. */
  dailyClosesCents?: number[];
  /** `YYYY-MM-DD` dates, same length as `dailyClosesCents` when present. */
  dailyClosesDates?: string[];
  /** Optional. Zero is reported. Missing volume is not turned into a slippage estimate. */
  latestDailyDollarVolume?: number;
  status: "scenario" | "stale" | "unavailable";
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
   * Local restrictions. This is not `AssetPolicy[]`. Replace the parameter
   * type with the exported policy type when that module exists, and map
   * `instrumentKey` / `rule` / `minUnitsHeld` / `holdingId` / `accountId`.
   */
  restrictions: readonly LiquidationRestriction[];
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
 * Canonical instrument key.
 * Stock and ETF symbols use `US_EQUITY:`. Bonds use `US_BOND:`.
 * Crypto uses `CRYPTO:BASE/USD` when the symbol does not already contain a slash.
 *
 * @param holding - Kind and symbol. The symbol is trimmed and uppercased.
 * @returns The key a restriction's `instrumentKey` should match.
 * Side effects: none.
 */
export function instrumentKeyForHolding(holding: Pick<Holding, "assetKind" | "symbol">): string {
  const symbol = holding.symbol.trim().toUpperCase();
  if (holding.assetKind === "crypto") {
    const pair = symbol.includes("/") ? symbol : `${symbol}/USD`;
    return `CRYPTO:${pair}`;
  }
  if (holding.assetKind === "bond") return `US_BOND:${symbol}`;
  return `US_EQUITY:${symbol}`;
}

/**
 * Ranks modeled sale bundles for one objective.
 * The search builds at most 25 distinct lot combinations: single-lot covers,
 * three greedy orders, a proportional trim, and 50/50 splits of the largest
 * holdings. Hard violations sort after bundles that can fund. Loss offset is
 * off unless `taxAssumptions.lossOffsetAssumed` is exactly true.
 *
 * @param input - Holdings, local restrictions, fixture observations, the net need, and assumptions.
 * @returns Candidates sorted for `input.objective`, exclusions, and warnings. The list length is at most 25.
 * @throws FinanceError `bad_amount` when the cash need is not a positive integer.
 * @throws FinanceError `bad_date` when a scenario date is not a real `YYYY-MM-DD`.
 * @throws FinanceError `bad_price` when a price, fee, or close is not a safe non-negative integer, or a fixture observation is not tagged `fixture`.
 * @throws FinanceError `bad_quantity` when units, pledges, or lot totals are inconsistent.
 * @throws FinanceError `duplicate_lot` when a lot id repeats.
 * @throws FinanceError `bad_restriction` when a minimum-units rule omits `minUnitsHeld`.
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
  if (built.evidence === "scenario_only") {
    warnings.push("market_evidence_scenario_only: No live market observation was supplied.");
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
  let sawStale = false;
  let sawMissing = false;
  let sawPriced = false;

  for (const holding of input.holdings) {
    const instrumentKey = instrumentKeyForHolding(holding);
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
    const rule = effectiveRule(input.restrictions, holding, instrumentKey);
    const pledge = pledges.get(holding.id);
    const pledgedTicks = reservedPledgeTicks(holding, pledge);
    const retainTicks = rule.minUnitsTicks;
    if (pledgedTicks + retainTicks > totalTicks) {
      throw new FinanceError(
        "overlapping_pledge",
        `Holding ${holding.id} pledges and retains more units than it holds.`,
      );
    }
    let excludedReason: string | null = null;
    const pledgedWithoutBreakdown =
      (holding.collateralPledged && !pledge) || pledge?.blocked === true;
    if (rule.neverSell) excludedReason = "NEVER_SELL";
    else if (resolved.priceCents === null) excludedReason = "NO_USABLE_PRICE";
    else if (pledgedWithoutBreakdown) excludedReason = "PLEDGED_NO_BREAKDOWN";
    else if (totalTicks - pledgedTicks - retainTicks <= 0n) excludedReason = "MIN_UNITS_RETAINED";

    if (excludedReason) {
      excluded.push({ instrumentKey, holdingId: holding.id, reasonCode: excludedReason });
    }
    const bookLots: PricedLot[] = [];
    if (!excludedReason && resolved.priceCents !== null) {
      let pledgeLeft = pledgedTicks;
      let retainLeft = retainTicks;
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
        const afterPledge = have - pledgedHere;
        const retainedHere = retainLeft < afterPledge ? retainLeft : afterPledge;
        retainLeft -= retainedHere;
        const available = afterPledge - retainedHere;
        if (available <= 0n) continue;
        const acquired = parseDay(lot.acquiredOn, `lot ${lot.id} acquiredOn`);
        const longTerm = calendarDaysBetween(acquired, tradeDate) > LONG_TERM_HOLDING_DAYS;
        bookLots.push({
          holdingId: holding.id,
          accountId: holding.accountId,
          instrumentKey,
          symbol: holding.symbol,
          assetKind: holding.assetKind,
          lotId: lot.id,
          acquiredOn: acquired,
          availableTicks: available,
          taxLot: lot,
          unitPriceCents: resolved.priceCents,
          basisKnown: !unavailableBasis.has(lot.id),
          longTerm,
          spreadBps: spreadFor(input, instrumentKey, holding.symbol),
          fixedFeeCents: input.executionAssumptions.fixedFeeCents,
          taxRate: longTerm ? context.longRate : context.shortRate,
          priceSource: resolved.source,
          soft: rule.soft,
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
      lots: bookLots,
    });
  }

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
        "Liquidation observations in this phase must use provenance fixture.",
      );
    }
    if (row.source !== "scenario" && row.source !== "manual_demo") {
      throw new FinanceError(
        "live_price_refused",
        "A fixture observation cannot use a live market source.",
      );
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

interface EffectiveRule {
  neverSell: boolean;
  minUnitsTicks: bigint;
  soft: string[];
}

/**
 * Most restrictive matching rule.
 * `never_sell` blocks the holding. Otherwise the highest `min_units_held`
 * is reserved. Soft rules are collected and do not block.
 *
 * @param restrictions - Local rules. Disabled rows are ignored.
 * @param holding - Position being tested.
 * @param instrumentKey - Canonical key.
 * @returns The hard block, the retained quantity, and soft warning codes.
 * @throws FinanceError `bad_restriction` when a minimum-units rule has no quantity.
 * Side effects: none.
 */
function effectiveRule(
  restrictions: readonly LiquidationRestriction[],
  holding: Holding,
  instrumentKey: string,
): EffectiveRule {
  let neverSell = false;
  let minUnits = 0n;
  const soft = new Set<string>();
  for (const rule of restrictions) {
    if (rule.enabled === false) continue;
    if (!matchesRestriction(rule, holding, instrumentKey)) continue;
    if (rule.rule === "never_sell") neverSell = true;
    if (rule.rule === "min_units_held") {
      if (rule.minUnitsHeld === undefined) {
        throw new FinanceError("bad_restriction", "min_units_held requires minUnitsHeld.");
      }
      const ticks = parseQuantity(rule.minUnitsHeld);
      if (ticks > minUnits) minUnits = ticks;
    }
    if (rule.rule === "avoid_selling") soft.add("avoid_selling");
    if (rule.rule === "approval_required") soft.add("approval_required");
  }
  if (neverSell) soft.clear();
  return { neverSell, minUnitsTicks: neverSell ? 0n : minUnits, soft: [...soft].sort() };
}

/**
 * @param rule - One restriction.
 * @param holding - Position.
 * @param instrumentKey - Canonical key.
 * @returns True when the rule names this holding.
 * Side effects: none.
 */
function matchesRestriction(
  rule: LiquidationRestriction,
  holding: Holding,
  instrumentKey: string,
): boolean {
  if (rule.holdingId && rule.holdingId !== holding.id) return false;
  if (rule.accountId && rule.accountId !== holding.accountId) return false;
  if (rule.instrumentKey) return rule.instrumentKey.toUpperCase() === instrumentKey;
  if (rule.symbol) return rule.symbol.trim().toUpperCase() === holding.symbol.trim().toUpperCase();
  return false;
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
  const soft = [...new Set(drafts.flatMap((draft) => draft.soft))].sort();
  for (const draft of drafts) {
    if (draft.gain !== null && draft.gain < 0 && draft.leg.instrumentKey.startsWith("CRYPTO:")) {
      soft.push("crypto_tax_treatment_unverified");
    } else if (draft.gain !== null && draft.gain < 0) {
      soft.push("wash_sale_review");
    }
  }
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
  return candidate.softPolicyWarnings.includes("avoid_selling") ? 1 : 0;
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
  if (facts.soft.includes("avoid_selling")) {
    lines.push(
      "This bundle uses a holding marked avoid_selling. The preference was not satisfied.",
    );
  }
  if (facts.soft.includes("approval_required")) {
    lines.push("A holding is marked approval_required. This comparison is not an approval.");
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
