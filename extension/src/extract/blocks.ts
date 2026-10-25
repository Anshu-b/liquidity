/**
 * Customer-price containers shared by the extractor and the select overlay.
 * These are page structures, not a merchant allowlist.
 */

/** Selectors for the main customer price. The overlay highlights the nearest match. */
export const CUSTOMER_PRICE_SELECTOR = [
  "[data-testid='customer-price']",
  "[class*='priceView-customer-price']",
  "[class*='customer-price']",
  ".priceView-hero-price",
].join(", ");

/**
 * Nearest main-price container around a click.
 *
 * @param element - Node under the pointer, including a span inside a split price.
 * @returns The closest customer-price or hero-price element, or null when the click is elsewhere.
 * Side effects: none.
 */
export function nearestCustomerPrice(element: Element): Element | null {
  return element.closest(CUSTOMER_PRICE_SELECTOR);
}
