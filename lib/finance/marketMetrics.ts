/**
 * @module
 * Historical volatility from caller-supplied closes.
 *
 * This module does not fetch prices. A series is usable only when every close
 * is a positive finite number. Equity, ETF, and bond series annualize with
 * `sqrt(252)`. Crypto annualizes with `sqrt(365)`. A book that mixes those
 * calendars does not get a combined volatility.
 */
import type { HoldingKind } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";

/** Trading-day annualization for stocks, ETFs, and bonds. */
export const ANNUALIZATION_EQUITY = 252;

/** Calendar-day annualization for crypto, which trades every day. */
export const ANNUALIZATION_CRYPTO = 365;

/**
 * Minimum number of daily log returns before a volatility is published.
 * Ten closes are nine returns, which is not enough. Twenty is the floor
 * used by the liquidation tests. Below it the result is `null`.
 */
export const MIN_LOG_RETURNS = 20;

/** One instrument's closes. Dates are `YYYY-MM-DD` when the caller has them. */
export interface CloseSeries {
  instrumentKey: string;
  assetKind: HoldingKind;
  /** Positive closes, oldest first. Cents or any positive price level. */
  closes: readonly number[];
  /** Same length as `closes` when present. Used to align a combined book. */
  dates?: readonly string[];
  /** Current mark in cents. Zero drops the name from a combined book. */
  weightCents: number;
}

/** Per-name volatility. `factor` is the annualization base, not a return. */
export interface AssetVolatility {
  instrumentKey: string;
  /** Annualized sample standard deviation, or null when the series is too short or dirty. */
  annualizedVolatility: number | null;
  /** `252` for equities and bonds, `365` for crypto, null when the series was rejected. */
  factor: typeof ANNUALIZATION_EQUITY | typeof ANNUALIZATION_CRYPTO | null;
}

/** Combined book plus the per-name figures. A null book has a machine reason. */
export interface PortfolioVolatility {
  /** Annualized volatility of the weighted book, or null when it cannot be stated. */
  annualized: number | null;
  /** Why `annualized` is null. Null when a number was published. */
  reason: string | null;
  perAsset: AssetVolatility[];
}

/**
 * Annualization base for one holding kind.
 *
 * @param assetKind - Holding kind. Property is not a holding kind.
 * @returns `365` for crypto and `252` for stock, ETF, and bond.
 * Side effects: none.
 */
export function annualizationFactor(
  assetKind: HoldingKind,
): typeof ANNUALIZATION_EQUITY | typeof ANNUALIZATION_CRYPTO {
  return assetKind === "crypto" ? ANNUALIZATION_CRYPTO : ANNUALIZATION_EQUITY;
}

/**
 * Annualized sample volatility of one close series.
 * Log returns use `ln(close_t / close_{t-1})`. Variance divides by `n - 1`.
 * The result is rounded to 8 decimal places so the same closes always print
 * the same number. It is a description of the supplied window, not a forecast.
 *
 * @param closes - Oldest-first positive price levels.
 * @param assetKind - Selects `sqrt(252)` or `sqrt(365)`.
 * @returns Annualized volatility, or null when fewer than {@link MIN_LOG_RETURNS} clean returns exist.
 * @throws FinanceError `bad_price` when a close is not a positive finite number.
 * Side effects: none.
 */
export function annualizedVolatilityFromCloses(
  closes: readonly number[],
  assetKind: HoldingKind,
): number | null {
  const returns = logReturns(closes);
  return annualize(returns, annualizationFactor(assetKind));
}

/**
 * Per-asset volatilities and, when the book shares one calendar, a weighted
 * portfolio volatility.
 * Equity and crypto are not forced onto one `sqrt` factor. If both have a
 * positive weight, combined volatility is null and `reason` is
 * `mixed_equity_crypto_calendar`. Names with fewer than {@link MIN_LOG_RETURNS}
 * clean returns stay null and also block the combined figure
 * (`incomplete_history`) when they still have weight.
 *
 * @param series - Closes, optional dates, and current weights in cents.
 * @returns Per-asset rows and either a combined number or a reason it was withheld.
 * @throws FinanceError `bad_price` when a weighted series contains a non-positive close.
 * Side effects: none.
 */
export function portfolioAnnualizedVolatility(series: readonly CloseSeries[]): PortfolioVolatility {
  const perAsset: AssetVolatility[] = series.map((row) => {
    const factor = annualizationFactor(row.assetKind);
    if (row.weightCents <= 0) {
      return { instrumentKey: row.instrumentKey, annualizedVolatility: null, factor };
    }
    try {
      return {
        instrumentKey: row.instrumentKey,
        annualizedVolatility: annualizedVolatilityFromCloses(row.closes, row.assetKind),
        factor,
      };
    } catch (error) {
      if (error instanceof FinanceError) {
        return { instrumentKey: row.instrumentKey, annualizedVolatility: null, factor: null };
      }
      throw error;
    }
  });

  const weighted = series.filter((row) => row.weightCents > 0);
  if (weighted.length === 0) {
    return { annualized: null, reason: "no_weighted_holdings", perAsset };
  }
  const factors = new Set(weighted.map((row) => annualizationFactor(row.assetKind)));
  if (factors.size > 1) {
    return { annualized: null, reason: "mixed_equity_crypto_calendar", perAsset };
  }
  if (
    perAsset.some((row, index) => series[index]?.weightCents && row.annualizedVolatility === null)
  ) {
    return { annualized: null, reason: "incomplete_history", perAsset };
  }

  const factor = annualizationFactor(weighted[0]?.assetKind ?? "stock");
  const aligned = alignReturns(weighted);
  if (aligned === null) {
    return { annualized: null, reason: "unaligned_dates", perAsset };
  }
  if (aligned.length < MIN_LOG_RETURNS) {
    return { annualized: null, reason: "incomplete_history", perAsset };
  }
  const annualized = portfolioVol(weighted, aligned, factor);
  return { annualized, reason: annualized === null ? "incomplete_history" : null, perAsset };
}

/**
 * @param closes - Oldest-first price levels.
 * @returns Daily log returns.
 * @throws FinanceError `bad_price` when any close is not a positive finite number.
 * Side effects: none.
 */
function logReturns(closes: readonly number[]): number[] {
  for (const close of closes) {
    if (!Number.isFinite(close) || close <= 0) {
      throw new FinanceError("bad_price", "A historical close must be a positive finite number.");
    }
  }
  const returns: number[] = [];
  for (let index = 1; index < closes.length; index += 1) {
    const previous = closes[index - 1];
    const current = closes[index];
    if (previous === undefined || current === undefined) continue;
    returns.push(Math.log(current / previous));
  }
  return returns;
}

/**
 * @param returns - Log returns.
 * @param factor - 252 or 365.
 * @returns Rounded annualized sample volatility, or null when the sample is short.
 * Side effects: none.
 */
function annualize(returns: readonly number[], factor: number): number | null {
  if (returns.length < MIN_LOG_RETURNS) return null;
  const variance = sampleVariance(returns);
  if (variance === null) return null;
  return round8(Math.sqrt(variance) * Math.sqrt(factor));
}

/**
 * Sample variance. Divides by `n - 1`.
 *
 * @param values - Observations.
 * @returns The variance, or null when fewer than 2 points exist.
 * Side effects: none.
 */
function sampleVariance(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const sumSq = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  return sumSq / (values.length - 1);
}

/**
 * @param value - Finite ratio.
 * @returns The value rounded half away from zero to 8 decimal places.
 * Side effects: none.
 */
function round8(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1e8)) / 1e8;
}

/**
 * Aligned one-day log-return rows.
 * When every series has dates, a return is kept only if the two dates are
 * adjacent observations in every series. When no series has dates, equal
 * lengths are aligned by index. Mixed date presence returns null.
 *
 * @param series - Weighted series of one asset class.
 * @returns One array of per-name log returns per aligned day, or null.
 * Side effects: none.
 */
function alignReturns(series: readonly CloseSeries[]): number[][] | null {
  const dated = series.filter((row) => row.dates && row.dates.length > 0);
  if (dated.length === 0) {
    const length = series[0]?.closes.length ?? 0;
    if (series.some((row) => row.closes.length !== length)) return null;
    const rows: number[][] = [];
    for (let index = 1; index < length; index += 1) {
      const day: number[] = [];
      for (const row of series) {
        const previous = row.closes[index - 1];
        const current = row.closes[index];
        if (previous === undefined || current === undefined || previous <= 0 || current <= 0) {
          return null;
        }
        day.push(Math.log(current / previous));
      }
      rows.push(day);
    }
    return rows;
  }
  if (dated.length !== series.length) return null;
  for (const row of series) {
    if (!row.dates || row.dates.length !== row.closes.length) return null;
    for (let index = 1; index < row.dates.length; index += 1) {
      const previous = row.dates[index - 1];
      const current = row.dates[index];
      if (previous === undefined || current === undefined || current <= previous) {
        throw new FinanceError("bad_price", "Historical dates must be strictly increasing.");
      }
    }
  }
  const first = series[0]?.dates;
  if (!first) return null;
  let common = new Set(first);
  for (const row of series.slice(1)) {
    const dates = new Set(row.dates);
    common = new Set([...common].filter((day) => dates.has(day)));
  }
  const ordered = [...common].sort();
  const indexOf = series.map((row) => {
    const lookup = new Map<string, number>();
    row.dates?.forEach((day, index) => lookup.set(day, index));
    return lookup;
  });
  const rows: number[][] = [];
  for (let index = 1; index < ordered.length; index += 1) {
    const previousDay = ordered[index - 1];
    const currentDay = ordered[index];
    if (previousDay === undefined || currentDay === undefined) continue;
    const positions = indexOf.map((lookup) => ({
      previous: lookup.get(previousDay),
      current: lookup.get(currentDay),
    }));
    if (
      positions.some((pair) => pair.previous === undefined || pair.current !== pair.previous + 1)
    ) {
      continue;
    }
    const day: number[] = [];
    for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex += 1) {
      const row = series[seriesIndex];
      const pair = positions[seriesIndex];
      if (!row || pair?.previous === undefined || pair.current === undefined) return null;
      const previous = row.closes[pair.previous];
      const current = row.closes[pair.current];
      if (previous === undefined || current === undefined) return null;
      day.push(Math.log(current / previous));
    }
    rows.push(day);
  }
  return rows;
}

/**
 * @param series - Weights.
 * @param aligned - Per-day log returns, one column per series.
 * @param factor - Shared annualization base.
 * @returns Annualized portfolio volatility, or null when a weight is unusable.
 * Side effects: none.
 */
function portfolioVol(
  series: readonly CloseSeries[],
  aligned: readonly number[][],
  factor: number,
): number | null {
  const weights = series.map((row) => row.weightCents);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return null;
  const normalized = weights.map((weight) => weight / total);
  const columns = series.map((_, index) => aligned.map((day) => day[index] ?? 0));
  let variance = 0;
  for (let left = 0; left < columns.length; left += 1) {
    for (let right = 0; right < columns.length; right += 1) {
      const covariance = sampleCovariance(columns[left] ?? [], columns[right] ?? []);
      if (covariance === null) return null;
      variance += (normalized[left] ?? 0) * (normalized[right] ?? 0) * covariance;
    }
  }
  if (variance < 0) variance = 0;
  return round8(Math.sqrt(variance) * Math.sqrt(factor));
}

/**
 * @param left - Aligned returns.
 * @param right - Aligned returns of the same length.
 * @returns Sample covariance, or null when the sample is short.
 * Side effects: none.
 */
function sampleCovariance(left: readonly number[], right: readonly number[]): number | null {
  if (left.length !== right.length || left.length < 2) return null;
  const meanLeft = left.reduce((sum, value) => sum + value, 0) / left.length;
  const meanRight = right.reduce((sum, value) => sum + value, 0) / right.length;
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) {
    sum += ((left[index] ?? 0) - meanLeft) * ((right[index] ?? 0) - meanRight);
  }
  return sum / (left.length - 1);
}
