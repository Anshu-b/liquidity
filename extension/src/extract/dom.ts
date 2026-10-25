/**
 * Semantic price candidates from visible text.
 * Input, textarea, and select values are never read.
 */
import type { PurchaseAmountKind } from "../../../lib/contracts/extension";
import { CUSTOMER_PRICE_SELECTOR } from "./blocks";
import {
  findMoneyTokens,
  isFinancingPhrase,
  isPriceRange,
  tokenIsInstallment,
  type MoneyToken,
} from "./money";
import type { PriceCandidate } from "./types";

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "HEAD"]);
const FORM_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "OPTION"]);

/**
 * Scores visible prices.
 *
 * @param document - Page document.
 * @returns Candidates and how many sensitive form controls were skipped. Their values are not returned.
 * Side effects: none.
 */
export function readDomPrices(document: Document): {
  candidates: PriceCandidate[];
  skippedSensitiveFields: number;
} {
  const candidates: PriceCandidate[] = [];
  let skippedSensitiveFields = 0;
  const root = document.body ?? document.documentElement;
  if (!root) return { candidates, skippedSensitiveFields };
  for (const element of root.querySelectorAll("*")) {
    if (SKIP_TAGS.has(element.tagName)) continue;
    if (FORM_TAGS.has(element.tagName)) {
      if (isSensitiveControl(element)) skippedSensitiveFields += 1;
      continue;
    }
    if (isHidden(element)) continue;
    const own = ownText(element);
    if (!own || own.length > 180) continue;
    if (isPriceRange(own) || parentIsRange(element)) continue;
    const tokens = findMoneyTokens(own);
    if (tokens.length === 0) continue;
    const context = labelContext(element, own);
    const labeled = scoreLabel(context);
    for (const token of tokens) {
      const installment = tokenIsInstallment(own, token) || followedByMonthly(element);
      const crossedOut = isCrossedOut(element);
      let score = labeled.score;
      if (installment) score -= 200;
      if (crossedOut) score -= 200;
      if (/trade-?\s*in|open-?box/.test(context)) score -= 200;
      candidates.push({
        amountCents: token.amountCents,
        currency: token.currency,
        amountKind: labeled.kind,
        source: "semantic_dom",
        label: `${labeled.kind} ${token.raw}`.slice(0, 80),
        score,
        installment,
        crossedOut,
        structured: false,
      });
    }
  }
  return { candidates, skippedSensitiveFields };
}

/**
 * True when a click landed on a control whose value must not be read.
 *
 * @param element - Event target.
 * @returns True for inputs, textareas, selects, and their options.
 * Side effects: none. Does not read `.value`.
 */
export function isFormControl(element: Element): boolean {
  return FORM_TAGS.has(element.tagName) || element.closest("input, textarea, select") !== null;
}

/**
 * True when the element's own text is an installment phrase around one amount.
 *
 * @param text - Visible text of the clicked element.
 * @param token - The amount inside it.
 * @returns The installment check from {@link tokenIsInstallment}.
 * Side effects: none.
 */
export function clickedTokenIsInstallment(text: string, token: MoneyToken): boolean {
  return tokenIsInstallment(text, token);
}

/**
 * Elements a price-select overlay may highlight.
 * Form controls are omitted so a card, login, or address field cannot be picked.
 *
 * @param document - The shopping document.
 * @returns At most 40 elements whose own text is one visible USD amount, plus merchant price blocks.
 * Side effects: none. Does not read input values.
 */
export function collectPriceTargets(document: Document): Element[] {
  const found: Element[] = [];
  const seen = new Set<Element>();
  const add = (element: Element | null) => {
    if (!element || seen.has(element) || found.length >= 40) return;
    if (isFormControl(element) || isHidden(element)) return;
    if (element.closest("input, textarea, select")) return;
    seen.add(element);
    found.push(element);
  };
  for (const element of document.querySelectorAll(
    `[itemprop='price'], ${CUSTOMER_PRICE_SELECTOR}`,
  )) {
    const full = (element.textContent ?? "").replace(/\s+/g, " ").trim();
    const block = element.matches(CUSTOMER_PRICE_SELECTOR);
    if (!block && full.replace(/\s+/g, "").length > 40) continue;
    if (block && full.length > 240) continue;
    if (isPriceRange(full) && !element.querySelector("span[aria-hidden='true']")) continue;
    if (isFinancingPhrase(full) && full.length < 48) continue;
    if (isCrossedOut(element)) continue;
    add(element);
  }
  const root = document.body ?? document.documentElement;
  if (!root) return found;
  for (const element of root.querySelectorAll("*")) {
    if (found.length >= 40) break;
    if (SKIP_TAGS.has(element.tagName) || FORM_TAGS.has(element.tagName)) continue;
    if (isHidden(element)) continue;
    const own = ownText(element);
    if (!own || own.length > 80) continue;
    if (isPriceRange(own) || parentIsRange(element)) continue;
    const usd = findMoneyTokens(own).filter((token) => token.currency === "USD");
    if (usd.length !== 1 || !usd[0]) continue;
    if (tokenIsInstallment(own, usd[0]) || followedByMonthly(element) || isFinancingPhrase(own)) {
      continue;
    }
    if (isCrossedOut(element)) continue;
    if (/trade-?\s*in|open-?box/.test(labelContext(element, own))) continue;
    add(element);
  }
  return found;
}

function scoreLabel(context: string): {
  kind: PurchaseAmountKind;
  score: number;
} {
  if (
    /order total|grand total|amount due|total due|cart total|bag total|checkout total/.test(
      context,
    ) &&
    !/subtotal|sub-total/.test(context)
  ) {
    return { kind: "final_total", score: 100 };
  }
  if (/estimated total|est\. total|estimated amount/.test(context)) {
    return { kind: "estimated_total", score: 90 };
  }
  if (/subtotal|sub-total/.test(context)) {
    return { kind: "subtotal", score: 80 };
  }
  if (/sale[\s-]*price|current price|your price|our price|now[\s-]*price/.test(context)) {
    return { kind: "item_price", score: 55 };
  }
  if (/\bprice\b/.test(context)) {
    return { kind: "item_price", score: 35 };
  }
  return { kind: "item_price", score: 12 };
}

function labelContext(element: Element, own: string): string {
  const parent = element.parentElement;
  const parts = [
    element.getAttribute("aria-label"),
    element.id,
    element.getAttribute("class"),
    element.previousElementSibling?.textContent,
    parent?.getAttribute("aria-label"),
    parent?.id,
    parent?.getAttribute("class"),
    own,
  ];
  return parts
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join(" ")
    .toLowerCase()
    .slice(0, 240);
}

function followedByMonthly(element: Element): boolean {
  const next = (element.nextElementSibling?.textContent ?? "").replace(/\s+/g, " ").trim();
  return isFinancingPhrase(next) && next.length <= 24;
}

function parentIsRange(element: Element): boolean {
  const parent = (element.parentElement?.textContent ?? "").replace(/\s+/g, " ").trim();
  return parent.length <= 80 && isPriceRange(parent);
}

function ownText(element: Element): string {
  let text = "";
  for (const node of element.childNodes) {
    if (node.nodeType === 3) text += node.textContent ?? "";
  }
  return text.replace(/\s+/g, " ").trim();
}

function isHidden(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (SKIP_TAGS.has(current.tagName)) return true;
    if (current.hasAttribute("hidden")) return true;
    if (current.getAttribute("aria-hidden") === "true") return true;
    const style = current.getAttribute("style") ?? "";
    if (/display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style)) return true;
    current = current.parentElement;
  }
  return false;
}

function isCrossedOut(element: Element): boolean {
  let current: Element | null = element;
  let depth = 0;
  while (current && depth < 4) {
    const tag = current.tagName;
    if (tag === "S" || tag === "DEL" || tag === "STRIKE") return true;
    const style = current.getAttribute("style") ?? "";
    if (/line-through/i.test(style)) return true;
    const hint = `${current.id} ${current.getAttribute("class") ?? ""}`.toLowerCase();
    if (
      /(^|[^a-z])(msrp|was-price|was_price|price-was|compare-at|compare_at|original-price|list-price|strike)/.test(
        hint,
      )
    ) {
      return true;
    }
    current = current.parentElement;
    depth += 1;
  }
  return false;
}

function isSensitiveControl(element: Element): boolean {
  const type = (element.getAttribute("type") ?? "").toLowerCase();
  if (type === "password" || type === "hidden") return true;
  const blob = [
    type,
    element.getAttribute("name"),
    element.getAttribute("id"),
    element.getAttribute("autocomplete"),
    element.getAttribute("placeholder"),
    element.getAttribute("aria-label"),
  ]
    .join(" ")
    .toLowerCase();
  return /password|cvv|cvc|cc-number|cc-exp|cc-csc|card|credit|ssn|social|address|email|login|username/.test(
    blob,
  );
}
