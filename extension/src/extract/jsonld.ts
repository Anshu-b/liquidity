/**
 * JSON-LD Product, Offer, and AggregateOffer reader.
 * Free-floating offers that are not attached to a product are ignored.
 */
import type { PriceCandidate } from "./types";
import { sanitizeProductText } from "./sanitize";

/** A structured offer plus the product title it belongs to. */
export interface JsonLdOffer {
  title: string | null;
  currency: string;
  amountCents: number | null;
  installment: boolean;
  ambiguous: boolean;
}

/**
 * Reads product offers from `application/ld+json` scripts.
 *
 * @param document - The page document. Script bodies are parsed as JSON, not evaluated.
 * @returns Offers attached to a Product or an ItemList of products. Invalid blocks are skipped.
 * Side effects: none. Does not send the script text anywhere.
 */
export function readJsonLd(document: Document): { offers: JsonLdOffer[]; warnings: string[] } {
  const offers: JsonLdOffer[] = [];
  const warnings: string[] = [];
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    const raw = script.textContent?.trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      warnings.push("A structured data block could not be read.");
      continue;
    }
    for (const node of collectNodes(parsed)) {
      if (!hasType(node, "Product")) continue;
      const title = typeof node.name === "string" ? sanitizeProductText(node.name, 160) : null;
      offers.push(...offersFromProduct(node, title));
    }
    for (const node of collectNodes(parsed)) {
      if (!hasType(node, "ItemList")) continue;
      const elements = arrayOf(node.itemListElement);
      for (const element of elements) {
        const item = record(element.item) ?? element;
        if (!hasType(item, "Product")) continue;
        const title = typeof item.name === "string" ? sanitizeProductText(item.name, 160) : null;
        offers.push(...offersFromProduct(item, title));
      }
    }
  }
  return { offers, warnings };
}

/**
 * Turns structured offers into ranked candidates.
 *
 * @param offers - Product offers from {@link readJsonLd}.
 * @returns Candidates. An installment or a spread of variant prices cannot win on its own.
 * Side effects: none.
 */
export function jsonLdCandidates(offers: readonly JsonLdOffer[]): PriceCandidate[] {
  const productGroups = new Map<string, JsonLdOffer[]>();
  for (const offer of offers) {
    const key = offer.title ?? "";
    const group = productGroups.get(key) ?? [];
    group.push(offer);
    productGroups.set(key, group);
  }
  const candidates: PriceCandidate[] = [];
  for (const group of productGroups.values()) {
    const priced = group.filter((offer) => offer.amountCents !== null);
    const distinct = new Set(priced.map((offer) => `${offer.currency}:${offer.amountCents}`));
    const ambiguous = distinct.size > 1 || group.some((offer) => offer.ambiguous);
    for (const offer of priced) {
      if (offer.amountCents === null) continue;
      candidates.push({
        amountCents: offer.amountCents,
        currency: offer.currency,
        amountKind: "item_price",
        source: "json_ld",
        label: offer.title ? `structured ${offer.title}` : "structured price",
        score: offer.installment || ambiguous ? 8 : 70,
        installment: offer.installment,
        crossedOut: false,
        structured: true,
      });
    }
  }
  return candidates;
}

function offersFromProduct(product: Record<string, unknown>, title: string | null): JsonLdOffer[] {
  const offerNodes = arrayOf(product.offers);
  const built = offerNodes.flatMap((offer) => explodeOffer(offer, title));
  return built;
}

function explodeOffer(offer: Record<string, unknown>, title: string | null): JsonLdOffer[] {
  if (hasType(offer, "AggregateOffer")) {
    const low = priceOf(offer.lowPrice, currencyOf(offer));
    const high = priceOf(offer.highPrice, currencyOf(offer));
    const currency = currencyOf(offer);
    if (!currency) return [];
    if (low.amountCents !== null && low.amountCents === high.amountCents) {
      return [
        { title, currency, amountCents: low.amountCents, installment: false, ambiguous: false },
      ];
    }
    return [{ title, currency, amountCents: null, installment: false, ambiguous: true }];
  }
  const currency = currencyOf(offer) ?? currencyOf(record(offer.priceSpecification) ?? {});
  if (!currency) return [];
  const priced = priceOf(offer.price, currency);
  if (priced.amountCents === null) {
    const spec = record(offer.priceSpecification);
    if (spec) {
      const nested = priceOf(spec.price, currencyOf(spec) ?? currency);
      return [
        {
          title,
          currency: currencyOf(spec) ?? currency,
          amountCents: nested.amountCents,
          installment: isInstallmentSpec(offer) || isInstallmentSpec(spec),
          ambiguous: false,
        },
      ];
    }
  }
  return [
    {
      title,
      currency,
      amountCents: priced.amountCents,
      installment: isInstallmentSpec(offer),
      ambiguous: false,
    },
  ];
}

function isInstallmentSpec(node: Record<string, unknown>): boolean {
  const specs = arrayOf(node.priceSpecification);
  return specs.some((spec) => {
    const unit = String(spec.unitText ?? spec.billingDuration ?? "").toUpperCase();
    return unit.includes("MON") || unit === "MONTH";
  });
}

function currencyOf(node: Record<string, unknown>): string | null {
  const value = node.priceCurrency;
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return code;
}

function priceOf(value: unknown, currency: string | null): { amountCents: number | null } {
  if (!currency) return { amountCents: null };
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return { amountCents: null };
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 1e-6) return { amountCents: null };
    if (cents <= 0 || cents > 25_000_000) return { amountCents: null };
    return { amountCents: cents };
  }
  if (typeof value !== "string") return { amountCents: null };
  const trimmed = value.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(trimmed)) return { amountCents: null };
  const eu = currency !== "USD" && trimmed.includes(",") && !trimmed.includes(".");
  const normalized = eu ? trimmed.replace(",", ".") : trimmed;
  const [whole, frac = ""] = normalized.split(".");
  if (!whole || frac.length > 2) return { amountCents: null };
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 25_000_000)
    return { amountCents: null };
  return { amountCents: cents };
}

function collectNodes(value: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  walk(value, out);
  return out;
}

function walk(value: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, out);
    return;
  }
  const node = record(value);
  if (!node) return;
  out.push(node);
  if (node["@graph"] !== undefined) walk(node["@graph"], out);
}

function arrayOf(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    const rows: Record<string, unknown>[] = [];
    for (const item of value) {
      const row = record(item);
      if (row) rows.push(row);
    }
    return rows;
  }
  const one = record(value);
  return one ? [one] : [];
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function hasType(node: Record<string, unknown>, expected: string): boolean {
  const raw = node["@type"];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.some((item) => {
    if (typeof item !== "string") return false;
    const short = item.replace(/^https?:\/\/schema\.org\//, "").replace(/^schema:/, "");
    return short === expected;
  });
}
