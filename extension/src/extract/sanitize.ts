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
