/**
 * @module
 * Parses Alpaca daily-bar pages.
 *
 * A bar with a non-positive close or an unreadable timestamp is dropped.
 * The same UTC date keeps the later timestamp. Nothing in the rejected body
 * is returned to the caller.
 */
import { z } from "zod";
import type { AlpacaBar } from "@/lib/providers/alpaca/types";

const barSchema = z
  .object({
    t: z.string().min(1),
    c: z.number(),
    v: z.number().optional(),
  })
  .passthrough();

const pageSchema = z
  .object({
    bars: z.record(z.string(), z.array(barSchema)).optional(),
    next_page_token: z.string().nullable().optional(),
  })
  .passthrough();

/** One symbol's raw bars before sort and dedupe. */
export interface ParsedPage {
  barsBySymbol: Map<string, AlpacaBar[]>;
  /** Next page token, or null when Alpaca did not send one. Unsafe tokens are dropped. */
  nextPageToken: string | null;
}

/**
 * Parses one Alpaca bars page.
 *
 * @param body - JSON already parsed. It is not copied into an error.
 * @returns Bars keyed by the symbol Alpaca used, plus a safe page token.
 * @throws Error when the body is not a bars page. The message does not include the body.
 * Side effects: none.
 */
export function parseBarsPage(body: unknown): ParsedPage {
  const parsed = pageSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error("Alpaca bars body did not match the daily-bar schema.");
  }
  const barsBySymbol = new Map<string, AlpacaBar[]>();
  for (const [symbol, rows] of Object.entries(parsed.data.bars ?? {})) {
    const bars: AlpacaBar[] = [];
    for (const row of rows) {
      const bar = normalizeBar(row.t, row.c, row.v);
      if (bar) bars.push(bar);
    }
    barsBySymbol.set(symbol, bars);
  }
  const token = parsed.data.next_page_token;
  const nextPageToken = token && /^[A-Za-z0-9_.=-]{1,512}$/.test(token) ? token : null;
  return { barsBySymbol, nextPageToken };
}

/**
 * Sorts, drops non-positive closes, and keeps one bar per UTC date.
 *
 * @param bars - Unsorted bars for one symbol.
 * @returns Oldest-first bars. Empty when none were usable.
 * Side effects: none.
 */
export function finalizeBars(bars: readonly AlpacaBar[]): AlpacaBar[] {
  const ordered = [...bars].sort((left, right) =>
    left.observedAt < right.observedAt ? -1 : left.observedAt > right.observedAt ? 1 : 0,
  );
  const byDate = new Map<string, AlpacaBar>();
  for (const bar of ordered) {
    if (!Number.isFinite(bar.close) || bar.close <= 0) continue;
    byDate.set(bar.date, bar);
  }
  return [...byDate.values()].sort((left, right) => (left.date < right.date ? -1 : 1));
}

/**
 * Converts a published dollar close to integer cents, half up for positive prices.
 *
 * @param close - Dollar close from Alpaca.
 * @returns Positive integer cents, or null when the close is not a positive cent price.
 * Side effects: none.
 */
export function closeDollarsToCents(close: number): number | null {
  if (!Number.isFinite(close) || close <= 0) return null;
  const cents = Math.round(close * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

/**
 * @param timestamp - Alpaca `t` value.
 * @param close - Alpaca `c` value.
 * @param volume - Alpaca `v` value, when present.
 * @returns A bar, or null when the timestamp or close cannot be used.
 * Side effects: none.
 */
function normalizeBar(
  timestamp: string,
  close: number,
  volume: number | undefined,
): AlpacaBar | null {
  if (!Number.isFinite(close) || close <= 0) return null;
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return null;
  const observedAt = new Date(parsed).toISOString();
  const date = observedAt.slice(0, 10);
  const safeVolume = volume !== undefined && Number.isFinite(volume) && volume >= 0 ? volume : null;
  return { date, close, volume: safeVolume, observedAt };
}
