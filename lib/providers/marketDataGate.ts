/**
 * @module
 * Credential gate for live market data.
 *
 * A3 owns the Alpaca adapter. This module does not call the network. Live
 * calls stay off even when the key variables are present, because no adapter
 * is implemented in this change and the default flag is false.
 */

/** One variable the gate looks at. The value is never copied onto this object. */
export interface MarketDataVariable {
  name: string;
  /** True when the variable is non-empty. The contents are not stored. */
  present: boolean;
}

/**
 * Result of the live-market gate.
 * `liveCallsPermitted` stays false until an adapter exists and the flag is on.
 */
export interface MarketDataGateReport {
  liveCallsPermitted: false;
  /** Why a live call is not made. Does not include secret values. */
  reason: string;
  /** Alpaca variable names and whether each one is set. */
  variables: MarketDataVariable[];
  /** True when `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is the string `true`. */
  flagEnabled: boolean;
}

const NAMES = [
  "ALPACA_API_KEY_ID",
  "ALPACA_API_SECRET_KEY",
  "ALPACA_DATA_BASE_URL",
  "ALPACA_STOCK_FEED",
  "LIQUIDITY_ENABLE_LIVE_MARKET_DATA",
] as const;

/**
 * Reports whether a live market read is allowed.
 *
 * @returns `liveCallsPermitted: false` always. The flag and key presence are
 *   reported without the values. A missing adapter is not a successful quote.
 * Side effects: reads the process environment. Does not log it.
 */
export function readMarketDataGate(): MarketDataGateReport {
  const variables = NAMES.map((name) => ({
    name,
    present: typeof process.env[name] === "string" && (process.env[name] ?? "").trim().length > 0,
  }));
  const flagEnabled = process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA === "true";
  const reason = flagEnabled
    ? "Live market data is flagged on, but the read-only Alpaca adapter is not implemented. No live call is made."
    : "LIQUIDITY_ENABLE_LIVE_MARKET_DATA is not true. Scenario marks stay scenario. No live call is made.";
  return { liveCallsPermitted: false, reason, variables, flagEnabled };
}
