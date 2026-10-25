/**
 * @module
 * Decision-layer wording. Engine identifiers stay in the raw analysis.
 * This file does not reprice a plan or drop a published sentence's meaning.
 */
import { cents, formatUsd } from "@/lib/contracts";
import { formatScenarioDate } from "@/components/jeronimo/motion/format";

const TICKER_NAME: Record<string, string> = {
  NVDA: "NVIDIA",
};

/**
 * A holding name safe to show on the decision screen.
 *
 * @param key - An instrument key such as `US_EQUITY:NVDA`, or a ticker.
 * @returns `NVIDIA` for NVDA. Other tickers stay as published. No raw `US_EQUITY` prefix.
 * Side effects: none.
 */
export function plainTicker(key: string): string {
  const ticker = key.includes(":") ? (key.split(":").pop() ?? key) : key;
  return TICKER_NAME[ticker] ?? ticker;
}

/**
 * Rewrites one engine sentence for the decision screen.
 *
 * @param text - A published reason, note, or policy label.
 * @returns Plain copy. A protected-holding sentence becomes
 *   `NVIDIA is protected, so we won't sell it.` Dates render as `Oct 29`.
 *   Integer cent phrases render as dollars. The raw instrument key is removed.
 * Side effects: none.
 */
export function plainSentence(text: string): string {
  const ticker = text.match(/US_EQUITY:([A-Z0-9.]+)/)?.[1];
  if (
    /POLICY_ASSET_PROTECTED/i.test(text) ||
    /never_sell/i.test(text) ||
    /protected and is excluded/i.test(text) ||
    /not an eligible sale/i.test(text) ||
    /blocked by never_sell/i.test(text)
  ) {
    const name = ticker ? (TICKER_NAME[ticker] ?? ticker) : "This holding";
    return `${name} is protected, so we won't sell it.`;
  }
  return text
    .replace(/US_EQUITY:([A-Z0-9.]+)/g, (_, symbol: string) => TICKER_NAME[symbol] ?? symbol)
    .replace(/(\d[\d,]*) cents/g, (_, amount: string) => {
      const value = Number(amount.replace(/,/g, ""));
      if (!Number.isSafeInteger(value)) return `${amount} cents`;
      return formatUsd(cents(value));
    })
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso) => formatScenarioDate(iso));
}

/**
 * Plain sentences with duplicates removed.
 *
 * @param texts - Engine sentences, in published order.
 * @returns The first copy of each plain sentence. Empty strings are dropped.
 * Side effects: none.
 */
export function plainSentences(texts: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of texts) {
    const plain = plainSentence(text).trim();
    if (!plain || seen.has(plain)) continue;
    seen.add(plain);
    out.push(plain);
  }
  return out;
}

/**
 * A policy label for the decision screen.
 *
 * @param label - The published policy label. It may contain an instrument key.
 * @param instrumentKey - The published instrument key.
 * @returns A never-sell rule as `NVIDIA is protected, so we won't sell it.`
 * Side effects: none.
 */
export function plainPolicyLabel(label: string, instrumentKey: string): string {
  if (/never_sell/i.test(label) || /never_sell/i.test(instrumentKey)) {
    return `${plainTicker(instrumentKey)} is protected, so we won't sell it.`;
  }
  return plainSentence(label);
}
