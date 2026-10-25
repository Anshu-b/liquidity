/**
 * Popup reopen behavior. Closing the popup must not leave an analysis in flight.
 */
import { describe, expect, it } from "vitest";
import { isoDate, purchaseDraftSchema } from "@/lib/contracts";
import {
  buildReviewDraft,
  canAnalyze,
  draftForTab,
  rememberDraft,
  reopenPopup,
  requestAnalyze,
  selectionMatches,
} from "../../../extension/src/popup/model";

const draft = purchaseDraftSchema.parse({
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 42800,
  currency: "USD",
  amountKind: "item_price",
  taxAndShippingIncluded: "unknown",
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-25",
});

describe("popup review model", () => {
  it("T28 restores a draft without starting analysis or keeping a result", () => {
    const opened = reopenPopup({ paired: true, personaId: "alex", draft });
    expect(opened.pendingAnalyze).toBe(false);
    expect(opened.result).toBeNull();
    expect(opened.analyzeState).toBe("idle");
    expect(canAnalyze(opened)).toBe(true);

    const started = requestAnalyze(opened);
    expect(started.pendingAnalyze).toBe(true);
    expect(started.analyzeState).toBe("loading");

    const reopened = reopenPopup({
      paired: started.paired,
      personaId: started.personaId,
      draft: started.draft,
    });
    expect(reopened.pendingAnalyze).toBe(false);
    expect(reopened.result).toBeNull();
    expect(reopened.analyzeState).toBe("idle");
  });

  it("does not analyze when the popup is unpaired or the draft is missing", () => {
    const unpaired = reopenPopup({ paired: false, personaId: null, draft });
    expect(canAnalyze(unpaired)).toBe(false);
    expect(requestAnalyze(unpaired)).toBe(unpaired);
    const empty = reopenPopup({ paired: true, personaId: "jordan", draft: null });
    expect(canAnalyze(empty)).toBe(false);
    expect(requestAnalyze(empty).pendingAnalyze).toBe(false);
  });

  it("builds a manual draft from the tab origin when extraction did not", () => {
    const missing = buildReviewDraft({
      merchant: "Example",
      title: "Headphones",
      amountText: "199.99",
      origin: null,
      extracted: null,
      intendedPurchaseOn: isoDate("2026-10-25"),
    });
    expect(missing).toBeNull();
    const typed = buildReviewDraft({
      merchant: "",
      title: "",
      amountText: "199.99",
      origin: "https://www.example-merchant.test",
      extracted: null,
      intendedPurchaseOn: isoDate("2026-10-25"),
    });
    expect(typed).toMatchObject({
      merchant: "example-merchant.test",
      siteOrigin: "https://www.example-merchant.test",
      amountCents: 19_999,
      extractionMethod: "manual",
    });
  });

  it("keeps a draft only for the same tab and the same URL", () => {
    const nike = { ...draft, merchant: "nike.example", amountCents: 16_500 };
    const stored = rememberDraft([], {
      tabId: 7,
      pageUrl: "https://www.example-merchant.test/p/court",
      draft: nike,
    });
    expect(draftForTab(stored, 7, "https://www.example-merchant.test/p/court#reviews")).toEqual(
      nike,
    );
    expect(draftForTab(stored, 7, "https://www.example-merchant.test/p/runner")).toBeNull();
    expect(draftForTab(stored, 8, "https://www.example-merchant.test/p/court")).toBeNull();
    const replaced = rememberDraft(stored, {
      tabId: 7,
      pageUrl: "https://www.example-merchant.test/p/runner",
      draft,
    });
    expect(replaced).toHaveLength(1);
    expect(replaced[0]?.pageUrl).toBe("https://www.example-merchant.test/p/runner");
    expect(
      selectionMatches(
        {
          tabId: 7,
          pageUrl: "https://www.example-merchant.test/p/runner",
          draft,
          warnings: [],
        },
        7,
        "https://www.example-merchant.test/p/runner?size=10",
      ),
    ).toBe(false);
  });
});
