/**
 * Structured prices that are not JSON-LD.
 * Meta tags, Shopify product objects already in the page, itemprop, and
 * Best Buy-style price blocks. Nothing here reads form values or fetches a URL.
 */
import { MAX_PURCHASE_CENTS } from "../../../lib/contracts/extension";
import { CUSTOMER_PRICE_SELECTOR } from "./blocks";
import { isFormControl } from "./dom";
import { dollarsToCents, findMoneyTokens, isFinancingPhrase, isPriceRange } from "./money";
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

/**
 * Reads one USD amount from itemprop price text.
 *
 * @param text - Visible text or a `content` fallback such as `Now $99.00` or `$3.97`. Cents are integers.
 * @returns The only USD amount, in cents. Null when the text is empty, a range, a financing phrase,
 *   or holds two different amounts (`Was $129 Now $99`). A repeated single amount is that amount.
 *   Does not throw.
 * Side effects: none. Does not read input values.
 */
export function itemPropAmountCents(text: string): number | null {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed || isPriceRange(trimmed) || isFinancingPhrase(trimmed)) return null;
  const direct = dollarsToCents(trimmed);
  if (direct !== null) return direct;
  const amounts = [
    ...new Set(
      findMoneyTokens(trimmed)
        .filter((token) => token.currency === "USD")
        .map((token) => token.amountCents),
    ),
  ];
  if (amounts.length !== 1) return null;
  return amounts[0] ?? null;
}

function readItemPropPrices(document: Document): PriceCandidate[] {
  const found: PriceCandidate[] = [];
  for (const node of document.querySelectorAll("[itemprop='price']")) {
    if (isFormControl(node) || hiddenContainer(node)) continue;
    const content = node.getAttribute("content")?.trim() ?? "";
    const cents =
      (content ? dollarsToCents(content) : null) ?? itemPropAmountCents(node.textContent ?? "");
    if (cents === null) continue;
    const currency = itemCurrency(node);
    found.push(structuredCandidate(cents, currency, "itemprop price"));
  }
  return found;
}

function readMerchantPriceBlocks(document: Document): PriceCandidate[] {
  const found: PriceCandidate[] = [];
  const nodes = [...document.querySelectorAll(CUSTOMER_PRICE_SELECTOR)];
  const leaves = nodes.filter(
    (node) => !nodes.some((other) => other !== node && node.contains(other)),
  );
  for (const node of leaves) {
    if (isFormControl(node) || hiddenContainer(node) || isWasBlock(node)) continue;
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
    const fromLabel = centsFromPriceText(label);
    if (fromLabel !== null) return fromLabel;
  }
  const hero = element.matches(".priceView-hero-price")
    ? element
    : element.querySelector(".priceView-hero-price");
  const root = hero ?? element;
  const split = centsFromLeafSpans(root);
  if (split !== null) return split;
  const hidden = composedAriaHidden(root);
  if (hidden) {
    const fromHidden = centsFromPriceText(hidden);
    if (fromHidden !== null) return fromHidden;
  }
  return centsFromPriceText((root.textContent ?? "").replace(/\s+/g, " ").trim());
}

/**
 * Reads one USD amount from composed price text.
 *
 * @param text - Visible or aria-hidden price text. A range or `/mo` phrase is rejected.
 * @returns Integer cents, or null when the text is not one full price.
 * A no-decimal run longer than three digits is rejected so `$19999` is not $19,999.
 * Side effects: none.
 */
function centsFromPriceText(text: string): number | null {
  if (!text || isPriceRange(text) || isFinancingPhrase(text)) return null;
  const tokens = findMoneyTokens(text).filter((token) => token.currency === "USD");
  if (tokens.length !== 1 || !tokens[0]) return null;
  const digits = tokens[0].raw.replace(/\D/g, "");
  if (!tokens[0].raw.includes(".") && digits.length > 3) return null;
  return tokens[0].amountCents;
}

function centsFromLeafSpans(root: Element): number | null {
  const leaves = [...root.querySelectorAll("span")].filter(
    (span) => span.querySelector("span") === null && !isWasBlock(span),
  );
  if (leaves.length < 2) return null;
  const numeric = leaves
    .map((span) => (span.textContent ?? "").replace(/\s+/g, "").trim())
    .filter((text) => text.length > 0 && text.length <= 12)
    .map((piece) => digitPiece(piece))
    .filter((piece): piece is string => piece !== null);
  if (numeric.length < 2) return null;
  const dollarPart = numeric[0];
  const centPart = numeric[numeric.length - 1];
  if (!dollarPart || !centPart || centPart.length !== 2 || dollarPart === centPart) return null;
  if (dollarPart.length > 6) return null;
  const amount = Number(dollarPart) * 100 + Number(centPart);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_PURCHASE_CENTS) return null;
  return amount;
}

function digitPiece(piece: string): string | null {
  const cleaned = piece.replace(/[$,]/g, "");
  if (/^\.\d{2}$/.test(cleaned)) return cleaned.slice(1);
  if (/^\d+$/.test(cleaned)) return cleaned;
  return null;
}

function composedAriaHidden(root: Element): string | null {
  const spans = [...root.querySelectorAll("span[aria-hidden='true']")];
  const outer = spans.filter((span) => !span.parentElement?.closest("span[aria-hidden='true']"));
  if (outer.length === 0) return null;
  const text = outer
    .map((span) => (span.textContent ?? "").replace(/\s+/g, ""))
    .join("")
    .trim();
  return text.length > 0 ? text : null;
}

function isWasBlock(element: Element): boolean {
  const tag = element.tagName;
  if (tag === "S" || tag === "DEL" || tag === "STRIKE") return true;
  const style = element.getAttribute("style") ?? "";
  if (/line-through/i.test(style)) return true;
  const hint = `${element.id} ${element.getAttribute("class") ?? ""}`.toLowerCase();
  return /(^|[^a-z])(msrp|was-price|was_price|price-was|compare-at|compare_at|original-price|list-price|strike)/.test(
    hint,
  );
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
