/**
 * Popup reopen behavior. Closing the popup must not leave an analysis in flight.
 */
import { describe, expect, it } from "vitest";
import { purchaseDraftSchema } from "@/lib/contracts";
import { canAnalyze, reopenPopup, requestAnalyze } from "../../../extension/src/popup/model";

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
});
