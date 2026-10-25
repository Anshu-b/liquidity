/**
 * Arms one click that reads a visible price.
 * The listener calls preventDefault so the click does not add the item to a cart.
 * It does not write HTML into the page.
 */
import { extractFromElement } from "../extract/pipeline";

const root = document.documentElement;
if (root.dataset.liquiditySelect !== "1") {
  root.dataset.liquiditySelect = "1";
  const previousCursor = root.style.cursor;
  root.style.cursor = "crosshair";
  const listener = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    event.preventDefault();
    event.stopPropagation();
    const outcome = extractFromElement(target, location.href);
    document.removeEventListener("click", listener, true);
    delete root.dataset.liquiditySelect;
    root.style.cursor = previousCursor;
    void chrome.storage.session.set({ pendingSelection: outcome });
  };
  document.addEventListener("click", listener, true);
}
