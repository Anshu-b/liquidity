/**
 * @module
 * In-memory session cache for Alpaca daily bars.
 *
 * Entries are keyed by the caller. The process-wide cache used by the route
 * includes the session id in that key, so two demos do not share a window.
 */
import type { HoldingKind } from "@/lib/contracts";
import type { AlpacaBar } from "@/lib/providers/alpaca/types";
import { ALPACA_HISTORY_CACHE_TTL_MS } from "@/lib/providers/alpaca/config";

/** One symbol stored after a successful Alpaca parse. */
export interface AlpacaCachedSeries {
  instrumentKey: string;
  symbol: string;
  assetKind: HoldingKind;
  bars: AlpacaBar[];
  feed: string;
  observedAt: string;
  start: string;
  storedAtMs: number;
}

/** A hit. `fresh` is false after the TTL, and the bars are still the real ones. */
export interface AlpacaCacheHit {
  entry: AlpacaCachedSeries;
  fresh: boolean;
}

/**
 * Session-scoped bar cache plus in-flight dedupe.
 * `read` returns null when the key was never stored.
 */
export interface AlpacaBarCache {
  /**
   * @param key - Caller-built key. This module does not parse it.
   * @param nowMs - Clock in milliseconds.
   * @returns The stored bars, or null.
   * Side effects: none.
   */
  read(key: string, nowMs: number): AlpacaCacheHit | null;
  /**
   * @param key - Caller-built key.
   * @param entry - Bars parsed from Alpaca. Do not store a fixture here.
   * Side effects: replaces the previous entry for `key`.
   */
  write(key: string, entry: AlpacaCachedSeries): void;
  /**
   * Runs `loader` once while callers of the same key share the promise.
   *
   * @param key - In-flight key, usually the whole venue batch.
   * @param loader - The GET. It may reject.
   * @returns The loader result.
   * Side effects: the loader's effects, once per key until it settles.
   */
  join<T>(key: string, loader: () => Promise<T>): Promise<T>;
  /**
   * @returns True when a live bar page was stored. Fixture rows are never written.
   * Side effects: none.
   */
  hasEntries(): boolean;
}

/**
 * Builds an empty cache.
 *
 * @param ttlMs - Fresh window in milliseconds. Defaults to 15 minutes.
 * @returns A cache that does not touch the network by itself.
 * Side effects: none.
 */
export function createAlpacaBarCache(ttlMs = ALPACA_HISTORY_CACHE_TTL_MS): AlpacaBarCache {
  const entries = new Map<string, AlpacaCachedSeries>();
  const inflight = new Map<string, Promise<unknown>>();
  return {
    read(key, nowMs) {
      const entry = entries.get(key);
      if (!entry) return null;
      return { entry, fresh: nowMs - entry.storedAtMs < ttlMs };
    },
    write(key, entry) {
      entries.set(key, entry);
    },
    join<T>(key: string, loader: () => Promise<T>): Promise<T> {
      const existing = inflight.get(key);
      if (existing) return existing as Promise<T>;
      const pending = loader().finally(() => {
        inflight.delete(key);
      });
      inflight.set(key, pending);
      return pending;
    },
    hasEntries() {
      return entries.size > 0;
    },
  };
}

/** Process cache shared by route handlers so parallel objectives share one GET. */
export const sharedAlpacaBarCache = createAlpacaBarCache();
