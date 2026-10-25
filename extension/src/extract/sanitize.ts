/**
 * Page text and URL cleanup for the extractor.
 * Query strings, fragments, and form values stay out of the draft.
 */
import { isPurchaseOrigin, type PurchaseDraft } from "../../../lib/contracts/extension";

/**
 * Keeps the origin of a page URL.
 *
 * @param pageUrl - The tab URL, which may include a path and tracking query.
 * @returns `scheme://host[:port]`, or null when the URL is not http(s) or is not an allowed origin.
 * Side effects: none.
 */
export function originOfPage(pageUrl: string): string | null {
  try {
    const origin = new URL(pageUrl).origin;
    return isPurchaseOrigin(origin) ? origin : null;
  } catch {
    return null;
  }
}

/**
 * Merchant label from an origin. The `www.` prefix is removed.
 *
 * @param origin - Sanitized origin from {@link originOfPage}.
 * @returns A hostname of at most 80 characters.
 * @throws If `origin` is not a URL. Callers pass an origin that already validated.
 * Side effects: none.
 */
export function merchantFromOrigin(origin: string): string {
  return new URL(origin).hostname.replace(/^www\./, "").slice(0, 80);
}

/**
 * Product title for a page whose price could not be grounded.
 *
 * @param document - The shopping document. `og:title` wins over `document.title`.
 * @param hostname - Merchant hostname such as `bestbuy.com`, or null when the tab URL is unusable.
 * @returns Trimmed title, or null when nothing remains. A trailing ` - Best Buy` style suffix is removed
 * when it matches `og:site_name` or the hostname. A color suffix such as ` - Black` stays.
 * Side effects: none.
 */
export function titleFromDocument(document: Document, hostname: string | null): string | null {
  const og = document.querySelector("meta[property='og:title']")?.getAttribute("content") ?? "";
  const site =
    document.querySelector("meta[property='og:site_name']")?.getAttribute("content") ?? "";
  const raw = og.trim() || document.title || "";
  const flat = raw
    .replace(/[\u0000-\u001f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return null;
  return sanitizeProductText(stripStoreSuffix(flat, site, hostname), 160);
}

function stripStoreSuffix(title: string, siteName: string, hostname: string | null): string {
  const match = /^(.*\S)\s+[-|–—]\s+([^-|–—]+)$/.exec(title);
  if (!match?.[1] || !match[2]) return title;
  const suffixKey = match[2]
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const siteKey = siteName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const hostLabel = (hostname ?? "").replace(/^www\./, "").split(".")[0] ?? "";
  const hostKey = hostLabel.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!suffixKey) return title;
  if (siteKey && suffixKey === siteKey) return match[1].trim();
  if (hostKey && (suffixKey === hostKey || suffixKey === `${hostKey}com`)) return match[1].trim();
  return title;
}

/**
 * Strips controls and markup from visible product text.
 *
 * @param value - Raw DOM or JSON-LD text. Not an HTML string that should be parsed.
 * @param max - Maximum characters kept. Excess is cut, not wrapped.
 * @returns Clean text, or null when nothing remains or a long digit run is present.
 * Side effects: none.
 */
export function sanitizeProductText(value: string, max: number): string | null {
  const clean = value
    .replace(/[\u0000-\u001f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  if (!clean) return null;
  if (/\d{13,}/.test(clean.replace(/[\s-]/g, ""))) return null;
  return clean;
}

/**
 * UTC calendar date for a purchase draft.
 *
 * @param now - Clock. The calendar day is the UTC date, not the host's local zone.
 * @returns `YYYY-MM-DD`.
 * Side effects: none.
 */
export function scenarioToday(now: Date = new Date()): PurchaseDraft["intendedPurchaseOn"] {
  return now.toISOString().slice(0, 10) as PurchaseDraft["intendedPurchaseOn"];
}
