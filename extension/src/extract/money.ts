/**
 * Visible money tokens.
 * A number without a currency marker is not treated as USD.
 */
import { MAX_PURCHASE_CENTS } from "../../../lib/contracts/extension";

/** One currency amount found in visible text. Cents are integers. */
export interface MoneyToken {
  currency: string;
  amountCents: number;
  raw: string;
  index: number;
}

interface Pattern {
  re: RegExp;
  currency: string | null;
  style: "us" | "eu";
}

const PATTERNS: Pattern[] = [
  {
    re: /(?:USD|US\$|\$)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/gi,
    currency: "USD",
    style: "us",
  },
  { re: /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*USD\b/gi, currency: "USD", style: "us" },
  { re: /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s+dollars\b/gi, currency: "USD", style: "us" },
  { re: /(?:EUR|€)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/gi, currency: "EUR", style: "eu" },
  { re: /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*EUR\b/gi, currency: "EUR", style: "eu" },
  { re: /(?:GBP|£)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/gi, currency: "GBP", style: "us" },
  { re: /\b(CAD|AUD)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/gi, currency: null, style: "us" },
];

/**
 * Parses a dollar string the person typed.
 *
 * @param input - Text such as `428.00` or `$1,299.50`. Commas are grouping, not decimals.
 * @returns Positive integer cents, or null when the text is not one or two decimal places.
 * Side effects: none. Does not use floating-point division.
 */
export function dollarsToCents(input: string): number | null {
  const trimmed = input.trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_PURCHASE_CENTS) return null;
  return cents;
}

/**
 * Formats integer cents for the popup.
 *
 * @param amountCents - Signed integer cents.
 * @returns A `$` string with two fraction digits. Not a second stored money field.
 * Side effects: none.
 */
export function formatCents(amountCents: number): string {
  const sign = amountCents < 0 ? "-" : "";
  const abs = Math.abs(amountCents);
  const dollars = Math.trunc(abs / 100).toLocaleString("en-US");
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars}.${frac}`;
}

/**
 * Finds currency amounts in a short string.
 *
 * @param text - Visible text. Callers do not pass raw HTML or input values.
 * @returns Tokens in source order. Overlaps keep the longer match. Discounts with a leading minus are omitted.
 * Side effects: none.
 */
export function findMoneyTokens(text: string): MoneyToken[] {
  const found: MoneyToken[] = [];
  for (const pattern of PATTERNS) {
    pattern.re.lastIndex = 0;
    for (const match of text.matchAll(pattern.re)) {
      const token = tokenFromMatch(text, match, pattern);
      if (token) found.push(token);
    }
  }
  found.sort((left, right) => left.index - right.index || right.raw.length - left.raw.length);
  const kept: MoneyToken[] = [];
  let end = -1;
  for (const token of found) {
    if (token.index < end) continue;
    kept.push(token);
    end = token.index + token.raw.length;
  }
  return kept;
}

/**
 * True when this amount is a monthly or installment figure.
 *
 * @param text - The element text that contained the token.
 * @param token - The amount inside `text`.
 * @returns True for `/mo`, "payments of", and "as low as". A nearby full price is not marked.
 * Side effects: none.
 */
export function tokenIsInstallment(text: string, token: MoneyToken): boolean {
  const before = text.slice(Math.max(0, token.index - 32), token.index).toLowerCase();
  const after = text
    .slice(token.index + token.raw.length, token.index + token.raw.length + 18)
    .toLowerCase();
  if (isFinancingPhrase(after)) return true;
  if (/as\s+low\s+as\s*$|payments?\s+of\s*$|interest-free\s*$/.test(before)) return true;
  return false;
}

/**
 * True when visible text is a monthly financing phrase.
 *
 * @param text - A short price string such as `$37.42/mo`.
 * @returns True for `/mo`, `/month`, "per month", and "monthly". A full price is not matched by itself.
 * Side effects: none.
 */
export function isFinancingPhrase(text: string): boolean {
  return /\/\s*mo\b|\/\s*month\b|\bper\s+month\b|\ba\s+month\b|\bmonthly\b/i.test(text);
}

/**
 * True when visible text is a low-to-high price range.
 *
 * @param text - Element text such as `$333.99 - $449.00`.
 * @returns True when two dollar amounts are joined by a dash. A single price is false.
 * Side effects: none.
 */
export function isPriceRange(text: string): boolean {
  return /\$\s*\d[\d,]*(?:\.\d{1,2})?\s*[-–—]\s*\$\s*\d/.test(text);
}

function tokenFromMatch(text: string, match: RegExpExecArray, pattern: Pattern): MoneyToken | null {
  const index = match.index ?? 0;
  const raw = match[0];
  if (isDiscount(text, index)) return null;
  if (index > 0 && /\d/.test(text[index - 1] ?? "")) return null;
  const tail = text[index + raw.length] ?? "";
  if (/\d/.test(tail)) return null;
  const currency = pattern.currency ?? match[1]?.toUpperCase() ?? "";
  const groups = pattern.currency === null ? match.slice(2) : match.slice(1);
  const whole = groups[0];
  const frac = groups[1];
  if (!whole || !currency) return null;
  const amountCents = pattern.style === "eu" ? parseEu(whole, frac) : parseUs(whole, frac);
  if (amountCents === null) return null;
  return { currency, amountCents, raw, index };
}

function isDiscount(text: string, index: number): boolean {
  const previous = text.slice(0, index).trimEnd().slice(-1);
  return previous === "-" || previous === "−" || previous === "–";
}

function parseUs(whole: string, frac: string | undefined): number | null {
  return joinCents(whole.replace(/,/g, ""), frac);
}

function parseEu(whole: string, frac: string | undefined): number | null {
  return joinCents(whole.replace(/\./g, ""), frac);
}

function joinCents(digits: string, frac: string | undefined): number | null {
  if (!/^\d+$/.test(digits)) return null;
  const fraction = frac ?? "";
  if (fraction.length > 2) return null;
  const cents = Number(digits) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_PURCHASE_CENTS) return null;
  return cents;
}
