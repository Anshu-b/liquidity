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

  it("permits a live read only when the flag is true and both keys are set", () => {
    const keyId = "test-alpaca-key-id";
    const secret = "test-alpaca-secret-value";
    const open = readMarketDataGate({
      ALPACA_API_KEY_ID: keyId,
      ALPACA_API_SECRET_KEY: secret,
      ALPACA_DATA_BASE_URL: "https://data.alpaca.markets",
      ALPACA_STOCK_FEED: "iex",
      LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "true",
    });
    expect(open.liveCallsPermitted).toBe(true);
    expect(open.flagEnabled).toBe(true);
    expect(open.keysPresent).toBe(true);
    expect(JSON.stringify(open)).not.toContain(keyId);
    expect(JSON.stringify(open)).not.toContain(secret);

    expect(
      readMarketDataGate({
        ALPACA_API_KEY_ID: keyId,
        ALPACA_API_SECRET_KEY: secret,
        LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "false",
      }).liveCallsPermitted,
    ).toBe(false);
    expect(
      readMarketDataGate({
        ALPACA_API_KEY_ID: keyId,
        LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "true",
      }).liveCallsPermitted,
    ).toBe(false);
    expect(
      readMarketDataGate({
        ALPACA_API_KEY_ID: keyId,
        ALPACA_API_SECRET_KEY: secret,
        LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "TRUE",
      }).liveCallsPermitted,
    ).toBe(false);
  });

  it("does not copy process env values into the report", () => {
    for (const name of NAMES) previous.set(name, process.env[name]);
    process.env.ALPACA_API_KEY_ID = "replace_me";
    process.env.ALPACA_API_SECRET_KEY = "replace_me";
    process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA = "true";
    const report = readMarketDataGate();
    expect(report.liveCallsPermitted).toBe(true);
    expect(report.reason).not.toContain("replace_me");
    expect(JSON.stringify(report)).not.toContain("replace_me");
    process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA = "false";
    expect(readMarketDataGate().liveCallsPermitted).toBe(false);
  });
});
