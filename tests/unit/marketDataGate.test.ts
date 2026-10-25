import { afterEach, describe, expect, it } from "vitest";
import { readMarketDataGate } from "@/lib/providers/marketDataGate";

const NAMES = [
  "ALPACA_API_KEY_ID",
  "ALPACA_API_SECRET_KEY",
  "ALPACA_DATA_BASE_URL",
  "ALPACA_STOCK_FEED",
  "LIQUIDITY_ENABLE_LIVE_MARKET_DATA",
] as const;

describe("market data credential gate", () => {
  const previous = new Map<string, string | undefined>();

  afterEach(() => {
    for (const name of NAMES) {
      const value = previous.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    previous.clear();
  });

  it("does not permit a live call when the flag is off or the adapter is missing", () => {
    for (const name of NAMES) previous.set(name, process.env[name]);
    process.env.ALPACA_API_KEY_ID = "replace_me";
    process.env.ALPACA_API_SECRET_KEY = "replace_me";
    process.env.ALPACA_DATA_BASE_URL = "https://data.alpaca.markets";
    process.env.ALPACA_STOCK_FEED = "iex";
    process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA = "true";
    const report = readMarketDataGate();
    expect(report.liveCallsPermitted).toBe(false);
    expect(report.flagEnabled).toBe(true);
    expect(report.reason).not.toContain("replace_me");
    expect(JSON.stringify(report)).not.toContain("replace_me");
    process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA = "false";
    expect(readMarketDataGate().liveCallsPermitted).toBe(false);
  });
});
