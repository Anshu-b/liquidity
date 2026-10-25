/**
 * @module
 * Alpaca market-data settings.
 *
 * Only the data host is used. Trading and account endpoints are not configured
 * here. Key values stay in the returned config and are not logged.
 */
import { sanitizeBaseUrl } from "@/lib/providers/http";
import { readCredential } from "@/lib/providers/mode";
import { readMarketDataGate } from "@/lib/providers/marketDataGate";

/** Documented market-data origin. The trading host is a different name. */
export const DEFAULT_ALPACA_DATA_BASE_URL = "https://data.alpaca.markets";

/** Basic-plan equity feed. This is not the consolidated tape. */
export const DEFAULT_ALPACA_STOCK_FEED = "iex";

/**
 * Per-attempt ceiling in milliseconds. Short on purpose so a stalled data
 * host does not hold a demo request for the full provider budget.
 */
export const ALPACA_ATTEMPT_TIMEOUT_MS = 2_000;

/** Wall-clock budget for one venue read, including its single retry, in milliseconds. */
export const ALPACA_TOTAL_BUDGET_MS = 4_000;

/**
 * Calendar days before `asOfDate` for the equity `start` parameter.
 * About 90 trading sessions plus a buffer. Alpaca omits `start` as "today only",
 * which is empty on a weekend.
 */
export const EQUITY_LOOKBACK_CALENDAR_DAYS = 140;

/** Calendar days before `asOfDate` for the crypto `start` parameter. 90 days plus a buffer. */
export const CRYPTO_LOOKBACK_CALENDAR_DAYS = 100;

/** How long a session may reuse historical daily bars before a refresh, in milliseconds. */
export const ALPACA_HISTORY_CACHE_TTL_MS = 15 * 60 * 1000;

/** Page size requested from Alpaca. Pagination still follows `next_page_token`. */
export const ALPACA_PAGE_LIMIT = 10_000;

/** Hard stop so a repeating page token cannot loop. */
export const ALPACA_MAX_PAGES = 5;

/** Read-only equity daily bars. Not an order route. */
export const STOCK_BARS_PATH = "/v2/stocks/bars";

/** Read-only crypto daily bars on the US venue. Not an order route. */
export const CRYPTO_BARS_PATH = "/v1beta3/crypto/us/bars";

/** Header Alpaca documents for the key id. The value is not logged. */
export const ALPACA_KEY_HEADER = "APCA-API-KEY-ID";

/** Header Alpaca documents for the secret. The value is not logged. */
export const ALPACA_SECRET_HEADER = "APCA-API-SECRET-KEY";

/** Resolved data-API settings. Secrets are null when the gate is closed. */
export interface AlpacaConfig {
  /** HTTPS origin. A non-HTTPS value is replaced with the default. */
  baseUrl: string;
  /** Key id, or null when it is blank. Not a query parameter. */
  keyId: string | null;
  /** Secret, or null when it is blank. Not a query parameter. */
  secret: string | null;
  /** Equity feed query value. Defaults to `iex`. */
  stockFeed: string;
  /** True only when {@link readMarketDataGate} permits a call. */
  liveCallsPermitted: boolean;
  /** Gate reason. Contains no secret. */
  gateReason: string;
}

/**
 * Reads the Alpaca data settings.
 *
 * @param env - Environment map. Values are not logged.
 * @returns The base URL, keys, feed, and gate. Blank keys are null.
 * Side effects: none.
 */
export function readAlpacaConfig(env: Record<string, string | undefined>): AlpacaConfig {
  const gate = readMarketDataGate(env);
  const feedRaw = readCredential(env, "ALPACA_STOCK_FEED") ?? DEFAULT_ALPACA_STOCK_FEED;
  const stockFeed = /^[A-Za-z0-9_-]{1,32}$/.test(feedRaw) ? feedRaw : DEFAULT_ALPACA_STOCK_FEED;
  const configured = sanitizeBaseUrl(
    readCredential(env, "ALPACA_DATA_BASE_URL"),
    DEFAULT_ALPACA_DATA_BASE_URL,
  );
  return {
    baseUrl: configured.startsWith("https://") ? configured : DEFAULT_ALPACA_DATA_BASE_URL,
    keyId: readCredential(env, "ALPACA_API_KEY_ID"),
    secret: readCredential(env, "ALPACA_API_SECRET_KEY"),
    stockFeed,
    liveCallsPermitted: gate.liveCallsPermitted,
    gateReason: gate.reason,
  };
}

/**
 * Subtracts calendar days from a `YYYY-MM-DD` date in UTC.
 *
 * @param asOfDate - Scenario date. Not interpreted in the local timezone.
 * @param days - Non-negative calendar days to move backward.
 * @returns The earlier `YYYY-MM-DD` date.
 * @throws Error when `asOfDate` is not a real calendar date. The message has no secret.
 * Side effects: none.
 */
export function utcCalendarDaysBefore(asOfDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asOfDate);
  if (!match) throw new Error("asOfDate must be YYYY-MM-DD.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error("asOfDate must be a real calendar date.");
  }
  utc.setUTCDate(utc.getUTCDate() - days);
  return utc.toISOString().slice(0, 10);
}
