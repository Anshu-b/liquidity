/**
 * @module
 * Credential gate for live Alpaca market data.
 *
 * This module does not call the network. A live read is permitted only when
 * `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is the string `true` and both Alpaca
 * key variables are non-empty. The values are never copied onto the report.
 */

/** One variable the gate looks at. The value is never copied onto this object. */
export interface MarketDataVariable {
  name: string;
  /** True when the variable is non-empty. The contents are not stored. */
  present: boolean;
}

/**
 * Result of the live-market gate.
 * `liveCallsPermitted` is true only when the flag is on and both keys are set.
 */
export interface MarketDataGateReport {
  /** True when a read-only Alpaca request may be sent. */
  liveCallsPermitted: boolean;
  /** Why a live call is or is not made. Does not include secret values. */
  reason: string;
  /** Alpaca variable names and whether each one is set. */
  variables: MarketDataVariable[];
  /** True when `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is the string `true`. */
  flagEnabled: boolean;
  /** True when both key variables are non-empty. The values are not stored. */
  keysPresent: boolean;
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
 * @param env - Environment map. Defaults to `process.env`. Values are not copied
 *   into the result.
 * @returns The flag, key presence, and a reason that contains no secret.
 *   `liveCallsPermitted` is true only for the exact flag `true` plus both keys.
 * Side effects: reads `env`. Does not log it.
 */
export function readMarketDataGate(
  env: Record<string, string | undefined> = process.env,
): MarketDataGateReport {
  const variables = NAMES.map((name) => ({
    name,
    present: typeof env[name] === "string" && (env[name] ?? "").trim().length > 0,
  }));
  const flagEnabled = env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA === "true";
  const keysPresent = variables
    .filter((row) => row.name === "ALPACA_API_KEY_ID" || row.name === "ALPACA_API_SECRET_KEY")
    .every((row) => row.present);
  if (!flagEnabled) {
    return {
      liveCallsPermitted: false,
      reason: "LIQUIDITY_ENABLE_LIVE_MARKET_DATA is not true. No live call is made.",
      variables,
      flagEnabled,
      keysPresent,
    };
  }
  if (!keysPresent) {
    return {
      liveCallsPermitted: false,
      reason: "ALPACA_API_KEY_ID or ALPACA_API_SECRET_KEY is missing. No live call is made.",
      variables,
      flagEnabled,
      keysPresent,
    };
  }
  return {
    liveCallsPermitted: true,
    reason: "Live read-only Alpaca market data is permitted. No order endpoint is called.",
    variables,
    flagEnabled,
    keysPresent,
  };
}
