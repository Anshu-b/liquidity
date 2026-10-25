/**
 * @module
 * Normalized Alpaca daily-bar results.
 *
 * `provenance` is `live` only when the bars were parsed from an Alpaca body.
 * A fixture row uses `source: "scenario"` and never `alpaca`.
 */
import type { HoldingKind } from "@/lib/contracts";

/** One daily bar after normalization. Dates are `YYYY-MM-DD` in UTC. */
export interface AlpacaBar {
  /** Session date taken from the bar timestamp in UTC. */
  date: string;
  /** Positive close in dollars, as published. Not cents. */
  close: number;
  /** Share or base volume when Alpaca sent a finite non-negative number. */
  volume: number | null;
  /** Original bar timestamp. */
  observedAt: string;
}

/** One instrument's bars, tagged so a fixture cannot look like Alpaca. */
export interface AlpacaSeries {
  instrumentKey: string;
  /** Alpaca symbol, such as `AAPL` or `BTC/USD`. */
  symbol: string;
  assetKind: HoldingKind;
  /** Oldest first. Empty when this symbol fell back to a fixture. */
  bars: AlpacaBar[];
  /** `live` only for bars parsed from Alpaca, including a stale cache of those bars. */
  provenance: "live" | "fixture";
  /** `alpaca` only when `provenance` is `live`. */
  source: "alpaca" | "scenario";
  /** `stale` is a cached Alpaca window after a failed refresh. */
  status: "live" | "stale" | "scenario" | "unavailable";
  /** Why this symbol is fixture or stale. Null on a fresh live read. No secrets. */
  fallbackReason: string | null;
  /** `iex` for equities, `us` for crypto, null on a fixture. */
  feed: string | null;
  /** Timestamp of the latest bar, or null when there are none. */
  observedAt: string | null;
}

/** Whole read. Each series carries its own provenance. */
export interface AlpacaMarketResult {
  /** `live` when at least one series was observed from Alpaca. */
  provenance: "live" | "fixture";
  /** Null only when every series is a fresh live read. No secrets and no response body. */
  fallbackReason: string | null;
  /** Stock feed, `us`, or both joined with `+`. Null when nothing was observed. */
  feed: string | null;
  /** `scenario` when nothing live was returned. `stale` when any live series is stale. */
  status: "live" | "stale" | "scenario";
  /** True when every live series was served from the session cache and no refresh ran. */
  fromCache: boolean;
  /** ISO-8601 clock time of this read. */
  retrievedAt: string;
  series: AlpacaSeries[];
}

/** One holding the liquidation route wants history for. */
export interface AlpacaInstrumentRequest {
  instrumentKey: string;
  /** Ticker or pair from the holding. Crypto without a slash is treated as `BASE/USD`. */
  symbol: string;
  assetKind: HoldingKind;
}

/** Input to {@link AlpacaMarketAdapter.readDailyBars}. */
export interface ReadDailyBarsInput {
  /** Demo session id. Cache entries are not shared across sessions. */
  sessionId: string;
  /** `YYYY-MM-DD`. The `start` query is this date minus the lookback. */
  asOfDate: string;
  instruments: readonly AlpacaInstrumentRequest[];
}

/**
 * Read-only daily bars.
 * `healthCheck` does not call the network.
 */
export interface AlpacaMarketAdapter {
  /**
   * Reads daily bars, or returns fixture rows when the gate or the call fails.
   *
   * @param input - Session, as-of date, and instruments.
   * @returns Tagged series. A failure is a fixture result, not a throw, except
   *   a programmer error in the caller.
   * Side effects: HTTPS GET to the Alpaca data host when the gate is open and
   *   the session cache is cold. Does not call a trading or account route.
   */
  readDailyBars(input: ReadDailyBarsInput): Promise<AlpacaMarketResult>;
  /**
   * Reports whether a live read is allowed and whether this process has seen one.
   *
   * @returns Status without key values.
   * Side effects: none.
   */
  healthCheck(): Promise<{
    status: "not_configured" | "degraded" | "connected";
    liveCallVerified: boolean;
    provenance: "live" | "fixture";
    fallbackReason: string | null;
  }>;
}
