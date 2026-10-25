/**
 * Structured prices that are not JSON-LD.
 * Meta tags, Shopify product objects already in the page, itemprop, and
 * Best Buy-style price blocks. Nothing here reads form values or fetches a URL.
 */
import { MAX_PURCHASE_CENTS } from "../../../lib/contracts/extension";
import { isFormControl } from "./dom";
import { dollarsToCents, findMoneyTokens } from "./money";
import { sanitizeProductText } from "./sanitize";
import type { PriceCandidate } from "./types";

/** Structured prices plus product titles found beside them. */
export interface StructuredRead {
  candidates: PriceCandidate[];
  titles: string[];
}

/**
 * Reads product prices from meta tags, embedded Shopify JSON, itemprop, and price blocks.
 *
 * @param document - The shopping document. Script text is parsed, not evaluated.
 * @returns Candidates. Shopify integer prices are cents. Meta and itemprop amounts are dollars.
 * Side effects: none. Does not request `/products/*.js`.
 */
export function readStructuredPrices(document: Document): StructuredRead {
  const candidates: PriceCandidate[] = [];
  const titles: string[] = [];
  candidates.push(...readMetaPrices(document));
  const shopify = readShopify(document);
  candidates.push(...shopify.candidates);
  titles.push(...shopify.titles);
  candidates.push(...readItemPropPrices(document));
  candidates.push(...readMerchantPriceBlocks(document));
  return { candidates, titles };
}

function readMetaPrices(document: Document): PriceCandidate[] {
  const pairs = [
    ["og:price:amount", "og:price:currency"],
    ["product:price:amount", "product:price:currency"],
  ] as const;
  const found: PriceCandidate[] = [];
  for (const [amountProp, currencyProp] of pairs) {
    const amount = metaContent(document, amountProp);
    if (!amount) continue;
    const cents = dollarsToCents(amount);
    if (cents === null) continue;
    const currency = (metaContent(document, currencyProp) ?? "USD").toUpperCase();
    found.push(structuredCandidate(cents, currency, "meta price"));
  }
  return found;
}

function readItemPropPrices(document: Document): PriceCandidate[] {
  const found: PriceCandidate[] = [];
  for (const node of document.querySelectorAll("[itemprop='price']")) {
    if (isFormControl(node) || hiddenContainer(node)) continue;
    const raw = node.getAttribute("content")?.trim() || (node.textContent ?? "");
    const cents = dollarsToCents(raw);
    if (cents === null) continue;
    const currency = itemCurrency(node);
    found.push(structuredCandidate(cents, currency, "itemprop price"));
  }
  return found;
}

function readMerchantPriceBlocks(document: Document): PriceCandidate[] {
  const found: PriceCandidate[] = [];
  const nodes = document.querySelectorAll(
    "[class*='priceView-customer-price'], [class*='customer-price']",
  );
  for (const node of nodes) {
    if (isFormControl(node) || hiddenContainer(node)) continue;
    const compact = (node.textContent ?? "").replace(/\s+/g, "");
    if (compact.length === 0 || compact.length > 40) continue;
    const cents = centsFromPriceBlock(node);
    if (cents === null) continue;
    found.push(structuredCandidate(cents, "USD", "customer price"));
  }
  return found;
}

function readShopify(document: Document): StructuredRead {
  const candidates: PriceCandidate[] = [];
  const titles: string[] = [];
  const scripts = document.querySelectorAll("script");
  for (const script of scripts) {
    const type = (script.getAttribute("type") ?? "").toLowerCase();
    if (type.includes("ld+json")) continue;
    const raw = script.textContent ?? "";
    if (!/ShopifyAnalytics|variants|"price"|product/i.test(raw)) continue;
    const product =
      extractObjectAfter(raw, "ShopifyAnalytics.meta.product") ??
      extractObjectAfter(raw, "meta.product") ??
      parseProductJson(raw, type);
    if (!product) continue;
    const read = shopifyProduct(product);
    candidates.push(...read.candidates);
    titles.push(...read.titles);
  }
  return { candidates, titles };
}

function shopifyProduct(product: Record<string, unknown>): StructuredRead {
  const titles: string[] = [];
  const title = firstTitle(product.title, product.name);
  if (title) titles.push(title);
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const amounts: number[] = [];
  for (const variant of variants) {
    if (!variant || typeof variant !== "object") continue;
    const row = variant as Record<string, unknown>;
    const cents = shopifyCents(row.price);
    if (cents !== null) amounts.push(cents);
    const variantTitle = firstTitle(row.name, row.title, row.public_title);
    if (variantTitle) titles.push(variantTitle);
  }
  if (amounts.length === 0) {
    const cents = shopifyCents(product.price);
    if (cents !== null) amounts.push(cents);
  }
  const distinct = [...new Set(amounts)];
  return {
    titles,
    candidates: distinct.map((cents) => structuredCandidate(cents, "USD", "shopify price")),
  };
}

function structuredCandidate(amountCents: number, currency: string, label: string): PriceCandidate {
  return {
    amountCents,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD",
    amountKind: "item_price",
    source: "semantic_dom",
    label,
    score: 75,
    installment: false,
    crossedOut: false,
    structured: true,
  };
}

/**
 * Rebuilds a price whose dollars and cents are split across spans.
 * Concatenated text such as `$19999` is not parsed as nineteen thousand dollars.
 *
 * @param element - A customer-price block. Input values are not read.
 * @returns Integer cents, or null when the block is not one USD price.
 * Side effects: none.
 */
export function centsFromPriceBlock(element: Element): number | null {
  const label = element.getAttribute("aria-label");
  if (label) {
    const labeled = findMoneyTokens(label).filter((token) => token.currency === "USD");
    if (labeled.length === 1 && labeled[0]) return labeled[0].amountCents;
  }
  const pieces = [...element.querySelectorAll("span")]
    .map((span) => (span.textContent ?? "").replace(/\s+/g, "").trim())
    .filter((text) => text.length > 0 && text.length <= 12);
  const numeric = pieces
    .map((piece) => piece.replace(/[$,]/g, ""))
    .filter((piece) => /^\d+$/.test(piece));
  if (numeric.length >= 2) {
    const dollarPart = numeric[0];
    const centPart = numeric[numeric.length - 1];
    if (
      dollarPart &&
      centPart &&
      centPart.length === 2 &&
      dollarPart !== centPart &&
      dollarPart.length <= 6
    ) {
      const amount = Number(dollarPart) * 100 + Number(centPart);
      if (Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_PURCHASE_CENTS) return amount;
    }
  }
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  const tokens = findMoneyTokens(text).filter((token) => token.currency === "USD");
  if (tokens.length === 1 && tokens[0]) return tokens[0].amountCents;
  return null;
}

function shopifyCents(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    if (value <= 0 || value > MAX_PURCHASE_CENTS) return null;
    return value;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    const cents = Number(trimmed);
    if (cents <= 0 || cents > MAX_PURCHASE_CENTS) return null;
    return cents;
  }
  return dollarsToCents(trimmed);
}

function metaContent(document: Document, property: string): string | null {
  const node = document.querySelector(`meta[property="${property}"]`);
  const content = node?.getAttribute("content")?.trim();
  return content ? content : null;
}

function itemCurrency(element: Element): string {
  const scope = element.closest("[itemscope]") ?? element.parentElement;
  const node = scope?.querySelector("[itemprop='priceCurrency']");
  const raw = node?.getAttribute("content") ?? node?.textContent ?? "";
  const code = raw.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) return code;
  if ((element.textContent ?? "").includes("€")) return "EUR";
  return "USD";
}

function hiddenContainer(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (current.hasAttribute("hidden")) return true;
    const style = current.getAttribute("style") ?? "";
    if (/display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style)) return true;
    current = current.parentElement;
  }
  return false;
}

function firstTitle(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const clean = sanitizeProductText(value, 160);
    if (clean) return clean;
  }
  return null;
}

function parseProductJson(raw: string, type: string): Record<string, unknown> | null {
  if (!type.includes("json") && !raw.trim().startsWith("{")) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.variants) && record.price === undefined) return null;
    return record;
  } catch {
    return null;
  }
}

function extractObjectAfter(source: string, token: string): Record<string, unknown> | null {
  const at = source.indexOf(token);
  if (at < 0) return null;
  const start = source.indexOf("{", at + token.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escape) escape = false;
      else if (char === "\\") escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(source.slice(start, index + 1)) as unknown;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
          return parsed as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
