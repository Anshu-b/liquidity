/**
 * @module
 * Read-only Alpaca market data. Import the factory from `@/lib/providers`.
 */
export { createAlpacaMarketAdapter } from "@/lib/providers/alpaca/adapter";
export type { AlpacaAdapterOptions } from "@/lib/providers/alpaca/adapter";
export { closeDollarsToCents } from "@/lib/providers/alpaca/parse";
export {
  ALPACA_HISTORY_CACHE_TTL_MS,
  ALPACA_KEY_HEADER,
  ALPACA_SECRET_HEADER,
  CRYPTO_BARS_PATH,
  CRYPTO_LOOKBACK_CALENDAR_DAYS,
  DEFAULT_ALPACA_DATA_BASE_URL,
  DEFAULT_ALPACA_STOCK_FEED,
  EQUITY_LOOKBACK_CALENDAR_DAYS,
  STOCK_BARS_PATH,
  utcCalendarDaysBefore,
} from "@/lib/providers/alpaca/config";
export { createAlpacaBarCache } from "@/lib/providers/alpaca/cache";
export type {
  AlpacaBar,
  AlpacaInstrumentRequest,
  AlpacaMarketAdapter,
  AlpacaMarketResult,
  AlpacaSeries,
  ReadDailyBarsInput,
} from "@/lib/providers/alpaca/types";
