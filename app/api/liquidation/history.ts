/**
 * @module
 * Maps an Alpaca read onto liquidation observations.
 *
 * Sale prices stay fixture marks. Only live Alpaca closes are copied, and the
 * public view reports bar counts and volatility rather than the raw bars.
 */
import type { HoldingKind } from "@/lib/contracts";
import {
  FinanceError,
  annualizationFactor,
  annualizedVolatilityFromCloses,
  type DailyCloseHistory,
} from "@/lib/finance";
import { closeDollarsToCents } from "@/lib/providers/alpaca";
import type { AlpacaMarketResult, AlpacaSeries } from "@/lib/providers/alpaca";

/** One symbol as the liquidation response describes it. No raw closes. */
export interface MarketHistorySeriesView {
  instrumentKey: string;
  symbol: string;
  provenance: "live" | "fixture";
  source: "alpaca" | "scenario";
  status: "live" | "stale" | "scenario";
  /** Why the row is fixture or stale. Null on a fresh live read. */
  fallbackReason: string | null;
  feed: string | null;
  /** Usable daily closes. Zero when the row is a fixture. */
  barCount: number;
  observedAt: string | null;
  /** Annualized sample volatility, or null when the window is too short. */
  annualizedVolatility: number | null;
  /** `252` for equities and bonds, `365` for crypto, null when volatility was withheld. */
  volatilityFactor: 252 | 365 | null;
}

/** Provenance block added to `POST /api/liquidation`. */
export interface MarketHistoryView {
  provenance: "live" | "fixture";
  fallbackReason: string | null;
  feed: string | null;
  status: "live" | "stale" | "scenario";
  fromCache: boolean;
  series: MarketHistorySeriesView[];
}

/**
 * Builds a fixture history block without calling a provider.
 *
 * @param reason - Why no live read was used. Must not contain a secret.
 * @returns A scenario view with no series.
 * Side effects: none.
 */
export function fixtureMarketHistory(reason: string): MarketHistoryView {
  return {
    provenance: "fixture",
    fallbackReason: reason,
    feed: null,
    status: "scenario",
    fromCache: false,
    series: [],
  };
}

/**
 * Converts adapter bars into integer-cent history for the ranker.
 * A live row whose closes are not positive cents is downgraded to a fixture
 * so it cannot be labeled Alpaca.
 *
 * @param market - Adapter result. Dollar closes are converted here.
 * @returns One row per series, in the same order.
 * Side effects: none.
 */
export function dailyCloseHistory(market: AlpacaMarketResult): DailyCloseHistory[] {
  return market.series.map((series) => toHistory(series));
}

/**
 * Public history summary. Volatility uses the same cent closes as the ranker.
 *
 * @param market - Adapter result.
 * @returns Provenance, feed, bar counts, and annualized volatility. No closes and no keys.
 * Side effects: none.
 */
export function describeMarketHistory(market: AlpacaMarketResult): MarketHistoryView {
  const history = dailyCloseHistory(market);
  const series = market.series.map((row, index) => viewSeries(row, history[index]));
  const live = series.filter((row) => row.provenance === "live");
  const reasons = [
    ...new Set(
      series
        .map((row) => row.fallbackReason)
        .filter((reason): reason is string => typeof reason === "string" && reason.length > 0),
    ),
  ];
  const feeds = [
    ...new Set(live.map((row) => row.feed).filter((feed): feed is string => Boolean(feed))),
  ];
  return {
    provenance: live.length > 0 ? "live" : "fixture",
    fallbackReason: reasons.length > 0 ? reasons.join(" ") : null,
    feed: feeds.length > 0 ? feeds.join("+") : null,
    status:
      live.length === 0
        ? "scenario"
        : live.some((row) => row.status === "stale")
          ? "stale"
          : "live",
    fromCache: market.fromCache && live.length > 0,
    series,
  };
}

/**
 * @param series - Adapter row.
 * @returns Cent history. Non-Alpaca and unusable rows are fixtures with no closes.
 * Side effects: none.
 */
function toHistory(series: AlpacaSeries): DailyCloseHistory {
  const closesCents: number[] = [];
  const dates: string[] = [];
  for (const bar of series.bars) {
    const cents = closeDollarsToCents(bar.close);
    if (cents === null) continue;
    closesCents.push(cents);
    dates.push(bar.date);
  }
  const usable =
    series.provenance === "live" &&
    series.source === "alpaca" &&
    (series.status === "live" || series.status === "stale") &&
    closesCents.length > 0;
  if (!usable) {
    return {
      instrumentKey: series.instrumentKey,
      provenance: "fixture",
      source: "scenario",
      status: "scenario",
      fallbackReason: series.fallbackReason ?? "No usable Alpaca closes were observed.",
      feed: null,
      closesCents: [],
      dates: [],
    };
  }
  return {
    instrumentKey: series.instrumentKey,
    provenance: "live",
    source: "alpaca",
    status: series.status === "stale" ? "stale" : "live",
    fallbackReason: series.fallbackReason,
    feed: series.feed,
    closesCents,
    dates,
  };
}

/**
 * @param series - Adapter row, used for the symbol and the observation time.
 * @param history - Cent history for the same position.
 * @returns A view row. Fixture rows have a null volatility.
 * Side effects: none.
 */
function viewSeries(
  series: AlpacaSeries,
  history: DailyCloseHistory | undefined,
): MarketHistorySeriesView {
  const live = history?.provenance === "live" && history.source === "alpaca";
  const volatility = live ? volatilityFor(series.assetKind, history) : emptyVolatility();
  return {
    instrumentKey: series.instrumentKey,
    symbol: series.symbol,
    provenance: live ? "live" : "fixture",
    source: live ? "alpaca" : "scenario",
    status: live ? (history?.status === "stale" ? "stale" : "live") : "scenario",
    fallbackReason: history?.fallbackReason ?? series.fallbackReason,
    feed: live ? (history?.feed ?? null) : null,
    barCount: live ? (history?.closesCents.length ?? 0) : 0,
    observedAt: live ? series.observedAt : null,
    annualizedVolatility: volatility.annualizedVolatility,
    volatilityFactor: volatility.factor,
  };
}

/**
 * @param assetKind - Selects `sqrt(252)` or `sqrt(365)`.
 * @param history - Live cent closes.
 * @returns Annualized volatility, or null when the sample is shorter than the finance floor.
 * Side effects: none.
 */
function volatilityFor(
  assetKind: HoldingKind,
  history: DailyCloseHistory | undefined,
): { annualizedVolatility: number | null; factor: 252 | 365 | null } {
  if (!history || history.closesCents.length === 0) return emptyVolatility();
  try {
    const annualizedVolatility = annualizedVolatilityFromCloses(history.closesCents, assetKind);
    if (annualizedVolatility === null) return emptyVolatility();
    return { annualizedVolatility, factor: annualizationFactor(assetKind) };
  } catch (error) {
    if (error instanceof FinanceError) return emptyVolatility();
    throw error;
  }
}

/**
 * @returns A withheld volatility.
 * Side effects: none.
 */
function emptyVolatility(): { annualizedVolatility: number | null; factor: 252 | 365 | null } {
  return { annualizedVolatility: null, factor: null };
}
