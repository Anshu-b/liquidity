/**
 * In-page price highlight. The popup closes before this runs, so clicks are
 * not swallowed by the toolbar. The overlay does not add to a cart or submit a form.
 */
import { collectPriceTargets } from "../extract/dom";

/** Removes the overlay and restores outlines. */
export interface PriceSelectHandle {
  /** Drops the highlight without choosing a price. */
  cancel: () => void;
}

/**
 * Finds the highlighted price that contains a click target.
 *
 * @param targets - Elements from {@link collectPriceTargets}.
 * @param element - The node under the pointer. Form controls are not targets.
 * @returns The nearest highlighted container, or null when the click missed every highlight.
 * Side effects: none.
 */
export function priceTargetAt(
  targets: readonly Element[],
  element: Element | null,
): Element | null {
  if (!element) return null;
  const hits = targets.filter((target) => target === element || target.contains(element));
  if (hits.length === 0) return null;
  return hits.reduce((nearest, target) => (nearest.contains(target) ? target : nearest));
}

/**
 * Highlights price-like elements and blocks other clicks from reaching the page.
 * The shield does not take pointer events, so the click target stays the price.
 * The capture-phase listener still stops that click before the store page acts on it.
 *
 * @param document - The tab document. A shadow host is appended and removed on pick or cancel.
 * @param onPick - Called with the element the person clicked. Not called for Esc or Cancel.
 * @param onClose - Called after the overlay is removed, including when the person cancels.
 * @returns A cancel handle. Calling it twice is safe.
 * Side effects: sets temporary outlines and listens for one click. Does not read input values or navigate.
 */
export function mountPriceSelectOverlay(
  document: Document,
  onPick: (element: Element) => void,
  onClose?: () => void,
): PriceSelectHandle {
  const targets = collectPriceTargets(document);
  const previous = targets.map((element) => {
    const style = (element as HTMLElement).style;
    return { element, outline: style.outline, outlineOffset: style.outlineOffset };
  });
  for (const element of targets) {
    const style = (element as HTMLElement).style;
    style.outline = "2px solid #287b63";
    style.outlineOffset = "2px";
  }

  const host = document.createElement("div");
  host.id = "liquidity-price-select";
  host.setAttribute("data-liquidity-overlay", "1");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    .shield { position: fixed; inset: 0; z-index: 2147483646; background: transparent; pointer-events: none; }
    .banner {
      position: fixed; top: 12px; left: 12px; right: 12px; z-index: 2147483647;
      display: flex; gap: 12px; align-items: center; justify-content: space-between;
      padding: 12px 14px; border-radius: 12px; background: #112d2a; color: #f6f7f2;
      font: 14px/1.4 "Segoe UI", sans-serif;
    }
    button {
      font: inherit; color: #112d2a; background: #b7f0ce; border: 0; border-radius: 999px;
      padding: 6px 12px; cursor: pointer;
    }
  `;
  const banner = document.createElement("div");
  banner.className = "banner";
  const message = document.createElement("p");
  message.style.margin = "0";
  message.textContent = targets.length
    ? "Click a highlighted price. This does not buy anything or add it to your cart."
    : "No price was highlighted. Press Esc and type the amount in Liquidity.";
  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "Cancel";
  banner.append(message, cancelButton);
  const shield = document.createElement("div");
  shield.className = "shield";
  shadow.append(style, shield, banner);
  document.documentElement.append(host);

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey, true);
    for (const row of previous) {
      const style = (row.element as HTMLElement).style;
      style.outline = row.outline;
      style.outlineOffset = row.outlineOffset;
    }
    host.remove();
    onClose?.();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cleanup();
  };
  const onClick = (event: MouseEvent) => {
    const path = event.composedPath();
    event.preventDefault();
    event.stopPropagation();
    if (path.includes(cancelButton)) {
      cleanup();
      return;
    }
    if (path.includes(host)) return;
    const ElementCtor = document.defaultView?.Element;
    const target = ElementCtor && event.target instanceof ElementCtor ? event.target : null;
    const price = priceTargetAt(targets, target);
    if (!price) return;
    cleanup();
    onPick(price);
  };
  cancelButton.addEventListener("click", (event) => {
    event.preventDefault();
    cleanup();
  });
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("click", onClick, true);
  return { cancel: cleanup };
}
