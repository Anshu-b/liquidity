/**
 * @module
 * Read-only Alpaca daily bars.
 *
 * Equity: `GET /v2/stocks/bars`. Crypto: `GET /v1beta3/crypto/us/bars`.
 * Both requests send `start`. Auth is the `APCA-API-KEY-ID` and
 * `APCA-API-SECRET-KEY` headers. No trading or account route is called.
 * A missing gate, a timeout, an HTTP error, or an empty book returns fixture
 * rows. A fixture row never uses source `alpaca`.
 */
import type { HoldingKind } from "@/lib/contracts";
import { ProviderHttpError } from "@/lib/providers/errors";
import { logFixtureFallback, requestJson } from "@/lib/providers/http";
import type { AdapterOptions } from "@/lib/providers/options";
import { resolveLog } from "@/lib/providers/options";
import { redactSecrets } from "@/lib/providers/redact";
import {
  ALPACA_ATTEMPT_TIMEOUT_MS,
  ALPACA_KEY_HEADER,
  ALPACA_MAX_PAGES,
  ALPACA_PAGE_LIMIT,
  ALPACA_SECRET_HEADER,
  ALPACA_TOTAL_BUDGET_MS,
  CRYPTO_BARS_PATH,
  CRYPTO_LOOKBACK_CALENDAR_DAYS,
  EQUITY_LOOKBACK_CALENDAR_DAYS,
  STOCK_BARS_PATH,
  readAlpacaConfig,
  utcCalendarDaysBefore,
} from "@/lib/providers/alpaca/config";
import {
  sharedAlpacaBarCache,
  type AlpacaBarCache,
  type AlpacaCachedSeries,
} from "@/lib/providers/alpaca/cache";
import { finalizeBars, parseBarsPage } from "@/lib/providers/alpaca/parse";
import type { AlpacaBar } from "@/lib/providers/alpaca/types";
import type {
  AlpacaInstrumentRequest,
  AlpacaMarketAdapter,
  AlpacaMarketResult,
  AlpacaSeries,
} from "@/lib/providers/alpaca/types";

/** Options for {@link createAlpacaMarketAdapter}. `cache` defaults to the process cache. */
export interface AlpacaAdapterOptions extends AdapterOptions {
  /** Isolated cache for tests. The route uses the shared process cache. */
  cache?: AlpacaBarCache;
}

interface NormalizedInstrument {
  instrumentKey: string;
  symbol: string;
  assetKind: HoldingKind;
  venue: "stock" | "crypto" | "unsupported";
}

interface VenueLoad {
  venue: "stock" | "crypto";
  path: string;
  feed: string;
  start: string;
  instruments: readonly NormalizedInstrument[];
}

/**
 * Builds the read-only market-data adapter.
 *
 * @param options - Environment, fetch, clock, and an optional cache.
 * @returns An adapter. No network call is made until `readDailyBars`.
 * Side effects: none.
 */
export function createAlpacaMarketAdapter(options: AlpacaAdapterOptions = {}): AlpacaMarketAdapter {
  const env = options.env ?? process.env;
  const config = readAlpacaConfig(env);
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const log = resolveLog(options);
  const now = options.now ?? (() => new Date());
  const cache = options.cache ?? sharedAlpacaBarCache;
  const secrets = [config.keyId, config.secret].filter((value): value is string => Boolean(value));
  let sawLive = false;
  let lastFallback: string | null = config.liveCallsPermitted ? null : config.gateReason;

  return {
    async readDailyBars(input) {
      const retrievedAt = now().toISOString();
      const instruments = normalizeInstruments(input.instruments);
      if (!config.liveCallsPermitted) {
        lastFallback = config.gateReason;
        return finish(fixtureSeries(instruments, config.gateReason), retrievedAt, false);
      }
      if (!input.sessionId.trim()) {
        const reason = "A session id is required before a market read. No live call is made.";
        lastFallback = reason;
        return finish(fixtureSeries(instruments, reason), retrievedAt, false);
      }
      let equityStart: string;
      let cryptoStart: string;
      try {
        equityStart = utcCalendarDaysBefore(input.asOfDate, EQUITY_LOOKBACK_CALENDAR_DAYS);
        cryptoStart = utcCalendarDaysBefore(input.asOfDate, CRYPTO_LOOKBACK_CALENDAR_DAYS);
      } catch {
        const reason = "asOfDate must be YYYY-MM-DD. No live call is made.";
        lastFallback = reason;
        return finish(fixtureSeries(instruments, reason), retrievedAt, false);
      }

      const unsupported = instruments.filter((row) => row.venue === "unsupported");
      const stocks = instruments.filter((row) => row.venue === "stock");
      const cryptos = instruments.filter((row) => row.venue === "crypto");
      const [stockOutcome, cryptoOutcome] = await Promise.all([
        loadVenue(
          {
            venue: "stock",
            path: STOCK_BARS_PATH,
            feed: config.stockFeed,
            start: equityStart,
            instruments: stocks,
          },
          input.sessionId,
        ),
        loadVenue(
          {
            venue: "crypto",
            path: CRYPTO_BARS_PATH,
            feed: "us",
            start: cryptoStart,
            instruments: cryptos,
          },
          input.sessionId,
        ),
      ]);
      const series = [
        ...fixtureSeries(
          unsupported,
          "This instrument is not on the Alpaca equity or crypto daily-bar endpoints.",
        ),
        ...stockOutcome.series,
        ...cryptoOutcome.series,
      ];
      const fetched = stockOutcome.fetched || cryptoOutcome.fetched;
      if (series.some((row) => row.provenance === "live" && row.status === "live")) sawLive = true;
      const result = finish(
        series,
        retrievedAt,
        !fetched && series.some((row) => row.provenance === "live"),
      );
      lastFallback = result.fallbackReason;
      if (result.provenance === "fixture" && result.fallbackReason) {
        logFixtureFallback("alpaca", "readDailyBars", result.fallbackReason, log);
      }
      return result;
    },
    async healthCheck() {
      if (!config.liveCallsPermitted) {
        return {
          status: "not_configured" as const,
          liveCallVerified: false,
          provenance: "fixture" as const,
          fallbackReason: config.gateReason,
        };
      }
      const verified = sawLive || cache.hasEntries();
      if (!verified && lastFallback) {
        return {
          status: "degraded" as const,
          liveCallVerified: false,
          provenance: "fixture" as const,
          fallbackReason: lastFallback,
        };
      }
      if (!verified) {
        return {
          status: "connected" as const,
          liveCallVerified: false,
          provenance: "fixture" as const,
          fallbackReason: "Alpaca is configured. No daily-bar read has succeeded in this process.",
        };
      }
      return {
        status: lastFallback ? ("degraded" as const) : ("connected" as const),
        liveCallVerified: true,
        provenance: "live" as const,
        fallbackReason: lastFallback,
      };
    },
  };

  /**
   * @param load - Venue, path, and symbols.
   * @param sessionId - Cache scope.
   * @returns Series for that venue and whether a GET ran.
   * Side effects: may GET the data host.
   */
  async function loadVenue(
    load: VenueLoad,
    sessionId: string,
  ): Promise<{ series: AlpacaSeries[]; fetched: boolean }> {
    if (load.instruments.length === 0) return { series: [], fetched: false };
    const nowMs = now().getTime();
    const fresh: AlpacaSeries[] = [];
    const needed: NormalizedInstrument[] = [];
    for (const instrument of load.instruments) {
      const hit = cache.read(symbolKey(sessionId, load, instrument.symbol), nowMs);
      if (hit?.fresh) {
        fresh.push(seriesFromCache(hit.entry, "live", null));
      } else {
        needed.push(instrument);
      }
    }
    if (needed.length === 0) return { series: fresh, fetched: false };

    const batchKey = `${sessionId}|${load.venue}|${load.feed}|${load.start}|${needed
      .map((row) => row.symbol)
      .sort()
      .join(",")}`;
    let failure: string | null = null;
    let pages: Map<string, AlpacaBar[]> | null = null;
    try {
      pages = await cache.join(batchKey, () => fetchPages(load, needed));
    } catch (error) {
      failure = scrub(failureText(load.venue, error), secrets);
    }
    if (!pages) {
      return {
        fetched: true,
        series: [
          ...fresh,
          ...needed.map((instrument) => {
            const hit = cache.read(symbolKey(sessionId, load, instrument.symbol), nowMs);
            if (hit) {
              return seriesFromCache(
                hit.entry,
                "stale",
                `Cached Alpaca ${load.venue} bars are stale after a failed refresh (${failure ?? "unknown"}).`,
              );
            }
            return fixtureOne(instrument, failure ?? `Alpaca ${load.venue} bars failed.`);
          }),
        ],
      };
    }

    const series = needed.map((instrument) => {
      const bars = finalizeBars(pages?.get(instrument.symbol) ?? []);
      if (bars.length === 0) {
        const hit = cache.read(symbolKey(sessionId, load, instrument.symbol), nowMs);
        if (hit) {
          return seriesFromCache(
            hit.entry,
            "stale",
            `Cached Alpaca ${load.venue} bars are stale after an empty refresh.`,
          );
        }
        return fixtureOne(instrument, `Alpaca returned no daily bars for ${instrument.symbol}.`);
      }
      const observedAt = bars[bars.length - 1]?.observedAt ?? retrievedFallback(now);
      const entry: AlpacaCachedSeries = {
        instrumentKey: instrument.instrumentKey,
        symbol: instrument.symbol,
        assetKind: instrument.assetKind,
        bars,
        feed: load.feed,
        observedAt,
        start: load.start,
        storedAtMs: nowMs,
      };
      cache.write(symbolKey(sessionId, load, instrument.symbol), entry);
      return seriesFromCache(entry, "live", null);
    });
    return { series: [...fresh, ...series], fetched: true };
  }

  /**
   * @param load - Venue path and feed.
   * @param instruments - Symbols to request. Already normalized.
   * @returns Bars keyed by Alpaca symbol.
   * @throws ProviderHttpError when the data host does not return a usable page.
   * Side effects: one or more GETs. The URL does not contain the keys.
   */
  async function fetchPages(
    load: VenueLoad,
    instruments: readonly NormalizedInstrument[],
  ): Promise<Map<string, AlpacaBar[]>> {
    const collected = new Map<string, AlpacaBar[]>();
    let pageToken: string | null = null;
    const seenTokens = new Set<string>();
    for (let page = 0; page < ALPACA_MAX_PAGES; page += 1) {
      const params: Record<string, string> = {
        symbols: instruments.map((row) => row.symbol).join(","),
        timeframe: "1Day",
        start: load.start,
        limit: String(ALPACA_PAGE_LIMIT),
      };
      if (load.venue === "stock") {
        params.feed = load.feed;
        params.adjustment = "all";
      }
      if (pageToken) params.page_token = pageToken;
      const response = await requestJson({
        provider: "alpaca",
        url: buildDataUrl(config.baseUrl, load.path, params),
        init: {
          method: "GET",
          redirect: "error",
          headers: {
            accept: "application/json",
            [ALPACA_KEY_HEADER]: config.keyId ?? "",
            [ALPACA_SECRET_HEADER]: config.secret ?? "",
          },
        },
        attemptTimeoutMs: ALPACA_ATTEMPT_TIMEOUT_MS,
        totalBudgetMs: ALPACA_TOTAL_BUDGET_MS,
        retryNetwork: true,
        retryStatuses: [429, 500, 502, 503, 504],
        fetchImpl,
        now: () => now().getTime(),
        ...(options.createSignal ? { createSignal: options.createSignal } : {}),
      });
      let parsed;
      try {
        parsed = parseBarsPage(response.body);
      } catch {
        throw new ProviderHttpError("alpaca", response.status, false, "invalid_json");
      }
      for (const [symbol, bars] of parsed.barsBySymbol) {
        const prior = collected.get(symbol) ?? [];
        collected.set(symbol, prior.concat(bars));
      }
      if (!parsed.nextPageToken || seenTokens.has(parsed.nextPageToken)) break;
      seenTokens.add(parsed.nextPageToken);
      pageToken = parsed.nextPageToken;
    }
    return collected;
  }
}

/**
 * @param baseUrl - HTTPS origin.
 * @param path - Absolute data-API path.
 * @param params - Query. `start` is required by the caller.
 * @returns The request URL. It has no API key.
 * Side effects: none.
 */
function buildDataUrl(baseUrl: string, path: string, params: Record<string, string>): string {
  const url = new URL(path, `${baseUrl}/`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (!url.searchParams.get("start")) {
    throw new Error("Alpaca daily bars require an explicit start date.");
  }
  return url.toString();
}

/**
 * @param instruments - Caller rows.
 * @returns Deduped rows with a venue. Bonds and odd tickers are unsupported.
 * Side effects: none.
 */
function normalizeInstruments(
  instruments: readonly AlpacaInstrumentRequest[],
): NormalizedInstrument[] {
  const seen = new Set<string>();
  const rows: NormalizedInstrument[] = [];
  for (const instrument of instruments) {
    const key = instrument.instrumentKey.trim();
    if (!key || seen.has(key.toUpperCase())) continue;
    seen.add(key.toUpperCase());
    const classified = classify(instrument.assetKind, instrument.symbol);
    rows.push({
      instrumentKey: key,
      symbol: classified.symbol,
      assetKind: instrument.assetKind,
      venue: classified.venue,
    });
  }
  return rows;
}

/**
 * @param assetKind - Holding kind.
 * @param symbol - Raw ticker.
 * @returns The Alpaca symbol and which endpoint can serve it.
 * Side effects: none.
 */
function classify(
  assetKind: HoldingKind,
  symbol: string,
): { symbol: string; venue: NormalizedInstrument["venue"] } {
  const ticker = symbol.trim().toUpperCase();
  if (assetKind === "crypto") {
    const pair = ticker.includes("/") ? ticker : `${ticker}/USD`;
    if (/^[A-Z0-9]{2,10}\/[A-Z]{3,6}$/.test(pair)) return { symbol: pair, venue: "crypto" };
    return { symbol: pair || ticker || "UNKNOWN", venue: "unsupported" };
  }
  if (assetKind === "bond" || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(ticker)) {
    return { symbol: ticker || "UNKNOWN", venue: "unsupported" };
  }
  return { symbol: ticker, venue: "stock" };
}

/**
 * @param instruments - Rows that will not be fetched.
 * @param reason - Safe explanation.
 * @returns Fixture series. Source is `scenario`.
 * Side effects: none.
 */
function fixtureSeries(
  instruments: readonly NormalizedInstrument[],
  reason: string,
): AlpacaSeries[] {
  return instruments.map((instrument) => fixtureOne(instrument, reason));
}

/**
 * @param instrument - One row.
 * @param reason - Safe explanation. No response body.
 * @returns A fixture series with no bars.
 * Side effects: none.
 */
function fixtureOne(instrument: NormalizedInstrument, reason: string): AlpacaSeries {
  return {
    instrumentKey: instrument.instrumentKey,
    symbol: instrument.symbol,
    assetKind: instrument.assetKind,
    bars: [],
    provenance: "fixture",
    source: "scenario",
    status: "scenario",
    fallbackReason: scrub(reason, []),
    feed: null,
    observedAt: null,
  };
}

/**
 * @param entry - Cached Alpaca bars.
 * @param status - `live` inside the TTL, `stale` after a failed refresh.
 * @param fallbackReason - Null for a fresh hit.
 * @returns A live series. Source stays `alpaca`.
 * Side effects: none.
 */
function seriesFromCache(
  entry: AlpacaCachedSeries,
  status: "live" | "stale",
  fallbackReason: string | null,
): AlpacaSeries {
  return {
    instrumentKey: entry.instrumentKey,
    symbol: entry.symbol,
    assetKind: entry.assetKind,
    bars: entry.bars.map((bar) => ({ ...bar })),
    provenance: "live",
    source: "alpaca",
    status,
    fallbackReason,
    feed: entry.feed,
    observedAt: entry.observedAt,
  };
}

/**
 * @param sessionId - Demo session.
 * @param load - Venue and window.
 * @param symbol - Alpaca symbol.
 * @returns The per-session cache key.
 * Side effects: none.
 */
function symbolKey(sessionId: string, load: VenueLoad, symbol: string): string {
  return `${sessionId}|${load.venue}|${load.feed}|${load.start}|${symbol}`;
}

/**
 * @param series - Tagged rows.
 * @param retrievedAt - ISO clock time.
 * @param fromCache - True when no GET ran and a live series was reused.
 * @returns The overall result. Fixture rows stay `scenario`.
 * Side effects: none.
 */
function finish(
  series: readonly AlpacaSeries[],
  retrievedAt: string,
  fromCache: boolean,
): AlpacaMarketResult {
  const live = series.filter((row) => row.provenance === "live");
  const provenance = live.length > 0 ? "live" : "fixture";
  const stale = live.some((row) => row.status === "stale");
  const feeds = [
    ...new Set(live.map((row) => row.feed).filter((feed): feed is string => Boolean(feed))),
  ];
  const reasons = [
    ...new Set(
      series.map((row) => row.fallbackReason).filter((reason): reason is string => Boolean(reason)),
    ),
  ];
  return {
    provenance,
    fallbackReason: reasons.length > 0 ? reasons.join(" ") : null,
    feed: feeds.length > 0 ? feeds.join("+") : null,
    status: provenance === "fixture" ? "scenario" : stale ? "stale" : "live",
    fromCache: fromCache && provenance === "live",
    retrievedAt,
    series: [...series],
  };
}

/**
 * @param venue - Equity or crypto.
 * @param error - A thrown provider error.
 * @returns A short reason. The response body is not included.
 * Side effects: none.
 */
function failureText(venue: "stock" | "crypto", error: unknown): string {
  if (error instanceof ProviderHttpError) {
    if (error.kind === "timeout") return `Alpaca ${venue} bars timed out.`;
    if (error.status !== null) return `Alpaca ${venue} bars failed (http ${error.status}).`;
    return `Alpaca ${venue} bars failed (${error.kind}).`;
  }
  return `Alpaca ${venue} bars failed.`;
}

/**
 * @param reason - Text that might have picked up a key.
 * @param secrets - Key values to strip. They are not written back out.
 * @returns Redacted text.
 * Side effects: none.
 */
function scrub(reason: string, secrets: readonly string[]): string {
  let text = redactSecrets(reason);
  for (const secret of secrets) {
    if (secret.length >= 4) text = text.split(secret).join("<redacted>");
  }
  return text;
}

/**
 * @param clock - Adapter clock.
 * @returns An ISO timestamp.
 * Side effects: none.
 */
function retrievedFallback(clock: () => Date): string {
  return clock().toISOString();
}
