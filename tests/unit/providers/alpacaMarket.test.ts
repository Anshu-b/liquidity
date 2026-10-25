/**
 * P12 and P20. Fetch is mocked. No Alpaca key is required and none is logged.
 */
import { describe, expect, it, vi } from "vitest";
import { cents, isoDate, type Holding, type HoldingKind } from "@/lib/contracts";
import {
  annualizedVolatilityFromCloses,
  applyDailyCloseHistory,
  getEffectiveAssetRestrictions,
  rankLiquidationCandidates,
  type LiquidationMarketObservation,
} from "@/lib/finance";
import { createAlpacaMarketAdapter } from "@/lib/providers";
import {
  ALPACA_HISTORY_CACHE_TTL_MS,
  ALPACA_KEY_HEADER,
  ALPACA_SECRET_HEADER,
  CRYPTO_BARS_PATH,
  CRYPTO_LOOKBACK_CALENDAR_DAYS,
  EQUITY_LOOKBACK_CALENDAR_DAYS,
  STOCK_BARS_PATH,
  createAlpacaBarCache,
  utcCalendarDaysBefore,
} from "@/lib/providers/alpaca";
import { dailyCloseHistory, describeMarketHistory } from "@/app/api/liquidation/history";
import type { FetchLike } from "@/lib/providers/options";

const KEY = "test-alpaca-key-id";
const SECRET = "test-alpaca-secret-value";
const AS_OF = "2026-10-24";
const LIVE_ENV = {
  ALPACA_API_KEY_ID: KEY,
  ALPACA_API_SECRET_KEY: SECRET,
  LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "true",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bars(count: number, startClose: number, startDate = "2026-06-01") {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const close = startClose * (1 + ((index % 5) - 2) / 50);
    const t = new Date(start + index * 86_400_000).toISOString();
    rows.push({ t, o: close, h: close, l: close, c: Math.abs(close), v: 1_000 + index });
  }
  return rows;
}

function header(init: RequestInit | undefined, name: string): string | null {
  const headers = init?.headers;
  if (!headers || headers instanceof Headers || Array.isArray(headers)) return null;
  return headers[name] ?? null;
}

function adapterFor(
  fetchImpl: FetchLike,
  env: Record<string, string | undefined> = LIVE_ENV,
  nowMs = Date.parse("2026-10-24T15:00:00.000Z"),
) {
  const cache = createAlpacaBarCache();
  const logs: string[] = [];
  const clock = { nowMs };
  const adapter = createAlpacaMarketAdapter({
    env,
    fetchImpl,
    cache,
    now: () => new Date(clock.nowMs),
    log: (message) => logs.push(message),
  });
  return { adapter, cache, logs, clock };
}

describe("Alpaca health", () => {
  it("stays fixture until a daily bar is stored, including on another adapter sharing the cache", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === CRYPTO_BARS_PATH) return json({ bars: {}, next_page_token: null });
      return json({ bars: { AAPL: bars(30, 100) }, next_page_token: null });
    });
    const cache = createAlpacaBarCache();
    const now = () => new Date("2026-10-24T15:00:00.000Z");
    const gated = createAlpacaMarketAdapter({
      env: { ...LIVE_ENV, LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "false" },
      fetchImpl,
      cache,
      now,
    });
    expect(await gated.healthCheck()).toMatchObject({
      status: "not_configured",
      liveCallVerified: false,
      provenance: "fixture",
    });

    const ready = createAlpacaMarketAdapter({ env: LIVE_ENV, fetchImpl, cache, now });
    const before = await ready.healthCheck();
    expect(before).toMatchObject({
      status: "connected",
      liveCallVerified: false,
      provenance: "fixture",
    });
    expect(before.fallbackReason).toMatch(/No daily-bar read has succeeded/);
    expect(fetchImpl).not.toHaveBeenCalled();

    await ready.readDailyBars({
      sessionId: "session-health",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    const other = createAlpacaMarketAdapter({ env: LIVE_ENV, fetchImpl, cache, now });
    expect(await other.healthCheck()).toMatchObject({
      status: "connected",
      liveCallVerified: true,
      provenance: "live",
    });
  });

  it("labels a failed read as fixture and does not mark the call verified", async () => {
    const fetchImpl = vi.fn(async () => json({ message: "no" }, 401));
    const { adapter } = adapterFor(fetchImpl);
    await adapter.readDailyBars({
      sessionId: "session-fail",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    const health = await adapter.healthCheck();
    expect(health.status).toBe("degraded");
    expect(health.liveCallVerified).toBe(false);
    expect(health.provenance).toBe("fixture");
    expect(health.fallbackReason).toBeTruthy();
  });
});

describe("P12 price feed missing, Alpaca errors, and empty books", () => {
  it("does not call Alpaca when the gate is off or a key is missing", async () => {
    const fetchImpl = vi.fn();
    const off = adapterFor(fetchImpl, {
      ...LIVE_ENV,
      LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "false",
    });
    const gated = await off.adapter.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(gated.provenance).toBe("fixture");
    expect(gated.status).toBe("scenario");
    expect(gated.fallbackReason).toMatch(/not true/);
    expect(
      gated.series.every((row) => row.source === "scenario" && row.provenance === "fixture"),
    ).toBe(true);
    expect(JSON.stringify(gated)).not.toContain('"source":"alpaca"');

    const missing = adapterFor(fetchImpl, {
      ALPACA_API_KEY_ID: KEY,
      LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "true",
    });
    const denied = await missing.adapter.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(denied.provenance).toBe("fixture");
    expect(denied.fallbackReason).toMatch(/missing/);
    expect(denied.series[0]?.source).toBe("scenario");
  });

  it("sends start, feed, and auth headers, and keeps the keys out of the URL", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === CRYPTO_BARS_PATH) {
        return json({ bars: { "BTC/USD": bars(30, 60_000) }, next_page_token: null });
      }
      return json({ bars: { AAPL: bars(30, 100) }, next_page_token: null });
    });
    const { adapter } = adapterFor(fetchImpl);
    const result = await adapter.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments: [
        { instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" },
        { instrumentKey: "CRYPTO:BTC/USD", symbol: "BTC", assetKind: "crypto" },
      ],
    });
    expect(result.provenance).toBe("live");
    expect(result.fallbackReason).toBeNull();
    const urls = fetchImpl.mock.calls.map((call) => String(call[0]));
    const equity = urls.find((url) => url.includes(STOCK_BARS_PATH));
    const crypto = urls.find((url) => url.includes(CRYPTO_BARS_PATH));
    expect(equity).toBeDefined();
    expect(crypto).toBeDefined();
    const equityUrl = new URL(equity ?? "");
    const cryptoUrl = new URL(crypto ?? "");
    expect(equityUrl.searchParams.get("start")).toBe(
      utcCalendarDaysBefore(AS_OF, EQUITY_LOOKBACK_CALENDAR_DAYS),
    );
    expect(cryptoUrl.searchParams.get("start")).toBe(
      utcCalendarDaysBefore(AS_OF, CRYPTO_LOOKBACK_CALENDAR_DAYS),
    );
    expect(equityUrl.searchParams.get("timeframe")).toBe("1Day");
    expect(cryptoUrl.searchParams.get("timeframe")).toBe("1Day");
    expect(equityUrl.searchParams.get("feed")).toBe("iex");
    expect(equityUrl.searchParams.get("adjustment")).toBe("all");
    expect(cryptoUrl.searchParams.get("feed")).toBeNull();
    expect(cryptoUrl.searchParams.get("symbols")).toBe("BTC/USD");
    for (const url of urls) {
      expect(url).not.toContain(KEY);
      expect(url).not.toContain(SECRET);
      expect(url).not.toContain("/v2/orders");
      expect(url).not.toContain("/v2/account");
    }
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit | undefined][];
    for (const call of calls) {
      const init = call[1];
      expect(header(init, ALPACA_KEY_HEADER)).toBe(KEY);
      expect(header(init, ALPACA_SECRET_HEADER)).toBe(SECRET);
      expect(init?.method).toBe("GET");
    }
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("falls back to a fixture on 429, 401, timeout, and an empty book", async () => {
    const cases: { status: number | "timeout" | "empty"; detail: string }[] = [
      { status: 429, detail: "rate limit body must not leak" },
      { status: 401, detail: "unauthorized body must not leak" },
      { status: 500, detail: "server body must not leak" },
      { status: "timeout", detail: "timeout" },
      { status: "empty", detail: "empty" },
    ];
    for (const item of cases) {
      const fetchImpl = vi.fn(async () => {
        if (item.status === "timeout") {
          const error = new Error("The operation was aborted");
          error.name = "TimeoutError";
          throw error;
        }
        if (item.status === "empty") return json({ bars: { AAPL: [] }, next_page_token: null });
        return json({ message: item.detail }, item.status);
      });
      const { adapter, logs } = adapterFor(fetchImpl);
      const result = await adapter.readDailyBars({
        sessionId: `session-${String(item.status)}`,
        asOfDate: AS_OF,
        instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
      });
      expect(result.provenance).toBe("fixture");
      expect(result.status).toBe("scenario");
      expect(result.series[0]?.source).toBe("scenario");
      expect(result.series[0]?.provenance).toBe("fixture");
      expect(result.series[0]?.bars).toEqual([]);
      expect(result.fallbackReason).toBeTruthy();
      const encoded = JSON.stringify(result) + logs.join("\n");
      expect(encoded).not.toContain(item.detail);
      expect(encoded).not.toContain(SECRET);
      expect(encoded).not.toContain(KEY);
      if (item.status === 429) expect(result.fallbackReason).toMatch(/429/);
      if (item.status === "timeout") expect(result.fallbackReason).toMatch(/timed out/);
      if (item.status === "empty") expect(result.fallbackReason).toMatch(/no daily bars/);
    }
  });

  it("paginates with start still set and drops a non-positive close", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const token = new URL(url).searchParams.get("page_token");
      if (!token) {
        return json({
          bars: {
            AAPL: [
              { t: "2026-06-02T00:00:00.000Z", c: 11, v: 2 },
              { t: "2026-06-01T01:00:00.000Z", c: -5, v: 1 },
              { t: "2026-06-01T20:00:00.000Z", c: 10, v: 3 },
            ],
          },
          next_page_token: "NEXTTOKEN",
        });
      }
      return json({
        bars: { AAPL: [{ t: "2026-06-03T00:00:00.000Z", c: 12, v: 4 }] },
        next_page_token: null,
      });
    });
    const { adapter } = adapterFor(fetchImpl);
    const result = await adapter.readDailyBars({
      sessionId: "session-page",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const call of fetchImpl.mock.calls) {
      expect(new URL(String(call[0])).searchParams.get("start")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new URL(String(fetchImpl.mock.calls[1]?.[0])).searchParams.get("page_token")).toBe(
      "NEXTTOKEN",
    );
    expect(result.provenance).toBe("live");
    expect(result.series[0]?.bars.map((bar) => bar.close)).toEqual([10, 11, 12]);
    expect(result.series[0]?.bars.map((bar) => bar.date)).toEqual([
      "2026-06-01",
      "2026-06-02",
      "2026-06-03",
    ]);
  });

  it("reuses a session cache and does not reuse it for another session", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ bars: { AAPL: bars(5, 100) }, next_page_token: null }),
    );
    const { adapter } = adapterFor(fetchImpl);
    const input = {
      asOfDate: AS_OF,
      instruments: [
        { instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" as const },
      ],
    };
    const first = await adapter.readDailyBars({ ...input, sessionId: "session-a" });
    const second = await adapter.readDailyBars({ ...input, sessionId: "session-a" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(second.fromCache).toBe(true);
    expect(second.provenance).toBe("live");
    expect(second.series[0]?.bars).toEqual(first.series[0]?.bars);
    await adapter.readDailyBars({ ...input, sessionId: "session-b" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("P20 live bars stay stale when the API later fails", () => {
  it("keeps the cached Alpaca observation and never relabels a scenario mark", async () => {
    let down = false;
    const fetchImpl = vi.fn(async () => {
      if (down) return json({ message: "upstream down" }, 503);
      return json({
        bars: { AAPL: bars(8, 100) },
        next_page_token: null,
      });
    });
    const { adapter, clock, cache } = adapterFor(fetchImpl);
    const instruments = [
      { instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" as const },
      { instrumentKey: "US_EQUITY:NOPE", symbol: "NOPE", assetKind: "stock" as const },
    ];
    const live = await adapter.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments,
    });
    const apple = live.series.find((row) => row.symbol === "AAPL");
    const missing = live.series.find((row) => row.symbol === "NOPE");
    expect(apple?.provenance).toBe("live");
    expect(apple?.source).toBe("alpaca");
    expect(apple?.status).toBe("live");
    expect(missing?.provenance).toBe("fixture");
    expect(missing?.source).toBe("scenario");
    expect(missing?.bars).toEqual([]);

    down = true;
    clock.nowMs += ALPACA_HISTORY_CACHE_TTL_MS + 1_000;
    const stale = await adapter.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments,
    });
    const staleApple = stale.series.find((row) => row.symbol === "AAPL");
    const stillMissing = stale.series.find((row) => row.symbol === "NOPE");
    expect(stale.provenance).toBe("live");
    expect(stale.status).toBe("stale");
    expect(staleApple?.provenance).toBe("live");
    expect(staleApple?.source).toBe("alpaca");
    expect(staleApple?.status).toBe("stale");
    expect(staleApple?.bars).toEqual(apple?.bars);
    expect(staleApple?.fallbackReason).toMatch(/stale/);
    expect(stillMissing?.provenance).toBe("fixture");
    expect(stillMissing?.source).toBe("scenario");
    expect(JSON.stringify(stillMissing)).not.toContain('"source":"alpaca"');
    expect(JSON.stringify(stale)).not.toContain(SECRET);
    expect(JSON.stringify(stale)).not.toContain("upstream down");

    const closedFetch = vi.fn();
    const closed = createAlpacaMarketAdapter({
      env: { ...LIVE_ENV, LIQUIDITY_ENABLE_LIVE_MARKET_DATA: "false" },
      fetchImpl: closedFetch,
      cache,
    });
    const fixture = await closed.readDailyBars({
      sessionId: "session-a",
      asOfDate: AS_OF,
      instruments,
    });
    expect(closedFetch).not.toHaveBeenCalled();
    expect(fixture.provenance).toBe("fixture");
    expect(fixture.series.every((row) => row.source === "scenario")).toBe(true);
    expect(JSON.stringify(fixture)).not.toContain('"source":"alpaca"');
  });

  it("does not copy a fixture history row onto an observation as Alpaca", () => {
    const observation: LiquidationMarketObservation = {
      instrumentKey: "US_EQUITY:AAPL",
      assetKind: "stock",
      source: "scenario",
      provenance: "fixture",
      observedAt: "2026-10-24T00:00:00.000Z",
      retrievedAt: "2026-10-24T00:00:00.000Z",
      currency: "USD",
      priceCents: 10_000,
      status: "scenario",
    };
    const applied = applyDailyCloseHistory(
      [observation],
      [
        {
          instrumentKey: "US_EQUITY:AAPL",
          provenance: "fixture",
          source: "alpaca",
          status: "scenario",
          fallbackReason: "test fixture",
          feed: "iex",
          closesCents: [10_000, 10_100],
          dates: ["2026-06-01", "2026-06-02"],
        },
      ],
    );
    expect(applied[0]?.dailyClosesCents).toBeUndefined();
    expect(applied[0]?.historySource).toBeUndefined();
    expect(applied[0]?.provenance).toBe("fixture");
    expect(() =>
      rankLiquidationCandidates({
        snapshotVersion: 1,
        holdings: [sampleHolding("AAPL", "stock", 10_000)],
        restrictions: getEffectiveAssetRestrictions(
          { holdings: [sampleHolding("AAPL", "stock", 10_000)] },
          [],
        ),
        policies: [],
        marketObservations: [
          {
            ...observation,
            historyProvenance: "fixture",
            historySource: "alpaca",
            dailyClosesCents: [10_000, 10_100],
            dailyClosesDates: ["2026-06-01", "2026-06-02"],
          },
        ],
        netCashNeedCents: 1_000,
        cashNeededOn: "2026-12-21",
        asOfDate: AS_OF,
        taxAssumptions: {
          federalLongTermRate: 0.15,
          federalShortTermRate: 0.22,
          stateRate: 0,
          lossOffsetAssumed: false,
        },
        executionAssumptions: {
          equitySettlementBusinessDays: 1,
          cryptoAccessDays: 1,
          fixedFeeCents: 0,
        },
        objective: "lowest_modeled_cost",
      }),
    ).toThrow(/Alpaca source/);
  });
});

describe("daily bars feed marketMetrics", () => {
  it("annualizes equity with sqrt(252) and crypto with sqrt(365) without changing the sale mark", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === CRYPTO_BARS_PATH) {
        return json({ bars: { "BTC/USD": bars(40, 60_000) }, next_page_token: null });
      }
      return json({ bars: { AAPL: bars(40, 100) }, next_page_token: null });
    });
    const equity = adapterFor(fetchImpl);
    const equityResult = await equity.adapter.readDailyBars({
      sessionId: "session-metrics",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "US_EQUITY:AAPL", symbol: "AAPL", assetKind: "stock" }],
    });
    const equityHistory = dailyCloseHistory(equityResult);
    const equityView = describeMarketHistory(equityResult);
    const holding = sampleHolding("AAPL", "stock", 10_000);
    const ranked = rankLiquidationCandidates({
      snapshotVersion: 1,
      holdings: [holding],
      restrictions: getEffectiveAssetRestrictions({ holdings: [holding] }, []),
      policies: [],
      marketObservations: applyDailyCloseHistory(
        [
          {
            instrumentKey: "US_EQUITY:AAPL",
            assetKind: "stock",
            source: "scenario",
            provenance: "fixture",
            observedAt: "2026-10-24T00:00:00.000Z",
            retrievedAt: "2026-10-24T00:00:00.000Z",
            currency: "USD",
            priceCents: 10_000,
            status: "scenario",
          },
        ],
        equityHistory,
      ),
      netCashNeedCents: 1_000,
      cashNeededOn: "2026-12-21",
      asOfDate: AS_OF,
      taxAssumptions: {
        federalLongTermRate: 0.15,
        federalShortTermRate: 0.22,
        stateRate: 0,
        lossOffsetAssumed: false,
      },
      executionAssumptions: {
        equitySettlementBusinessDays: 1,
        cryptoAccessDays: 1,
        fixedFeeCents: 0,
      },
      objective: "balanced",
    });
    expect(equityView.series[0]?.volatilityFactor).toBe(252);
    expect(equityView.series[0]?.annualizedVolatility).toBe(
      annualizedVolatilityFromCloses(equityHistory[0]?.closesCents ?? [], "stock"),
    );
    expect(ranked.holdings[0]?.volatilityFactor).toBe(252);
    expect(ranked.holdings[0]?.annualizedVolatility).toBe(
      equityView.series[0]?.annualizedVolatility,
    );
    expect(ranked.candidates[0]?.legs.every((leg) => leg.priceProvenance === "fixture")).toBe(true);
    expect(ranked.warnings.join(" ")).toContain("Alpaca");
    expect(ranked.candidates[0]?.scoreExplanation.join(" ")).toContain("fixture marks");

    const crypto = adapterFor(fetchImpl);
    const cryptoResult = await crypto.adapter.readDailyBars({
      sessionId: "session-crypto",
      asOfDate: AS_OF,
      instruments: [{ instrumentKey: "CRYPTO:BTC/USD", symbol: "BTC", assetKind: "crypto" }],
    });
    const cryptoView = describeMarketHistory(cryptoResult);
    const cryptoHistory = dailyCloseHistory(cryptoResult);
    expect(cryptoView.series[0]?.feed).toBe("us");
    expect(cryptoView.series[0]?.volatilityFactor).toBe(365);
    expect(cryptoView.series[0]?.annualizedVolatility).toBe(
      annualizedVolatilityFromCloses(cryptoHistory[0]?.closesCents ?? [], "crypto"),
    );
    expect(cryptoView.provenance).toBe("live");
  });
});

function sampleHolding(symbol: string, assetKind: HoldingKind, priceCents: number): Holding {
  return {
    id: "holding-1",
    accountId: "brokerage",
    assetKind,
    symbol,
    units: "10",
    unitPriceCents: cents(priceCents),
    estimatedMarketValueCents: cents(priceCents * 10),
    lots: [
      {
        id: "lot-1",
        acquiredOn: isoDate("2020-01-15"),
        quantity: "10",
        remainingCostBasisCents: cents(priceCents * 5),
        eligibleForSpecificIdentification: true,
      },
    ],
    collateralPledged: false,
    observation: {
      origin: "scenario",
      observedAt: "2026-10-24T00:00:00.000Z",
      verification: "estimated",
    },
  };
}
