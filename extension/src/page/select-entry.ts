/**
 * Arms a price highlight after the popup closes.
 * The listener calls preventDefault so the click does not add the item to a cart.
 * The picked price is stored for the next time the popup opens.
 */
import { extractFromElement } from "../extract/pipeline";
import { mountPriceSelectOverlay } from "./select-overlay";

const root = document.documentElement;
if (root.dataset.liquiditySelect !== "1") {
  root.dataset.liquiditySelect = "1";
  const tabId = (globalThis as { __liquidityTabId?: number }).__liquidityTabId ?? 0;
  mountPriceSelectOverlay(
    document,
    (element) => {
      const outcome = extractFromElement(element, location.href);
      const pageUrl = location.href.split("#")[0] ?? location.href;
      void chrome.storage.session.set({
        pendingSelection: {
          tabId,
          pageUrl,
          draft: outcome.draft,
          warnings: outcome.warnings,
        },
      });
    },
    () => {
      delete root.dataset.liquiditySelect;
    },
  );
}
