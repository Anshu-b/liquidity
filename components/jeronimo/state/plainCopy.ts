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
 * A scenario holding name with no raw instrument code.
 *
 * @param symbol - The seed symbol, such as `SCN-B` or `BTC`.
 * @param kind - `crypto` or `security`. Unmapped security symbols stay as given.
 * @returns `Index fund, lot A (stock)` for SCN-A and `Tech stock, lot B (stock)` for SCN-B.
 *   BTC and ETH are `Bitcoin (crypto)` and `Ether (crypto)`. Any other `SCN-` code becomes
 *   `Stock lot` plus the suffix and `(stock)`. Other crypto symbols keep the symbol and add
 *   `(crypto)`. It does not throw.
 * Side effects: none.
 */
export function plainHoldingName(symbol: string, kind: "security" | "crypto" = "security"): string {
  if (symbol === "SCN-A") return "Index fund, lot A (stock)";
  if (symbol === "SCN-B") return "Tech stock, lot B (stock)";
  if (symbol === "BTC") return "Bitcoin (crypto)";
  if (symbol === "ETH") return "Ether (crypto)";
  if (symbol.startsWith("SCN-")) {
    const suffix = symbol.slice("SCN-".length);
    return suffix.length > 0 ? `Stock lot ${suffix} (stock)` : "Stock lot (stock)";
  }
  if (kind === "crypto") return `${symbol} (crypto)`;
  return symbol;
}

/**
 * Card title taken from the funding legs that are actually proposed.
 *
 * @param legs - Diagram sources in display order. `label` is the plain name on that node.
 * @returns That label when there is one leg. Several labels are joined in order, so the
 *   title names cash only when a cash leg is present. An empty list returns `Cash on hand`.
 *   It does not throw, and it does not add a leg the list does not contain.
 * Side effects: none.
 */
export function fundingMixTitle(legs: readonly { label: string }[]): string {
  const labels = legs.map((leg) => leg.label).filter((label) => label.length > 0);
  if (labels.length === 0) return "Cash on hand";
  if (labels.length === 1) return labels[0] ?? "Cash on hand";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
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
