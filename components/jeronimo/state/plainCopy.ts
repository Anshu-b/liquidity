/**
 * @module
 * Decision-layer wording. Engine identifiers stay in the raw analysis.
 * This file does not reprice a plan or drop a published sentence's meaning.
 */
import { cents, formatUsd } from "@/lib/contracts";
import { formatCents, formatScenarioDate } from "@/components/jeronimo/motion/format";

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
 * A card title taken from the holdings the candidate actually sells.
 *
 * @param candidate - A published candidate. Sold keys are instrument keys.
 * @returns `Sell DROP + ORCH` when the candidate sells. Otherwise the plain engine label.
 *   Two different sales do not share this title.
 * Side effects: none.
 */
export function candidateTitle(candidate: {
  label: string;
  portfolioImpact: { soldInstrumentKeys: readonly string[] };
}): string {
  const sold = candidate.portfolioImpact.soldInstrumentKeys.map((key) => plainTicker(key));
  if (sold.length > 0) return `Sell ${sold.join(" + ")}`;
  return plainSentence(candidate.label);
}

/**
 * Dollar line for one published total.
 *
 * @param totalCents - Integer cents, or null when the engine withheld a total.
 * @param feasible - The engine's feasibility flag for that candidate.
 * @returns `formatCents` of the total. `No complete plan` when a rejected candidate has no total.
 *   `Not computed` when a feasible candidate has no total.
 * Side effects: none.
 */
export function candidateCostLabel(totalCents: number | null, feasible: boolean): string {
  if (totalCents === null) return feasible ? "Not computed" : "No complete plan";
  return formatCents(totalCents);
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
