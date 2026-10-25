/**
 * Popup display fields copied from a purchase-impact body.
 */
import { describe, expect, it } from "vitest";
import { purchaseDraftSchema, purchaseImpactResultSchema } from "@/lib/contracts";
import { viewPurchaseImpact } from "../../../extension/src/popup/impactView";

const purchase = purchaseDraftSchema.parse({
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 30_000,
  currency: "USD",
  amountKind: "user_entered",
  taxAndShippingIncluded: true,
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-25",
});

function day(date: string, protectedClosingCents: number) {
  return {
    date,
    checkingClosingCents: protectedClosingCents,
    savingsClosingCents: 0,
    protectedClosingCents,
    conditionalClosingCents: protectedClosingCents,
    events: [],
    policyBreaches: [],
  };
}

describe("purchase impact popup view", () => {
  it("copies the verdict, protected cash, reasons, and timeline from the response", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview01",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { debitCashDeltaCents: -30_000 },
      paymentTiming: { timingConfidence: "confirmed" },
      existingObligations: [],
      incrementalFundingNeededCents: 0,
      baselineForecast: [day("2026-10-24", 180_000), day("2026-10-25", 150_000)],
      withPurchaseForecast: [day("2026-10-24", 180_000), day("2026-10-25", 120_000)],
      candidateSummaries: [
        {
          id: "plan-1",
          title: "Hypothetical plan is conditional",
          feasible: true,
          estimatedCostCents: 0,
        },
      ],
      rejectionReasons: ["payment_method_required"],
      warningCodes: ["payment_method_required", "tax_and_shipping_unknown"],
    });
    const view = viewPurchaseImpact(result);
    expect(view.verdict).toBe("Tradeoffs — existing payments stay in the picture");
    expect(view.disclaimer).toBe("Hypothetical preview — no money moved or purchase placed.");
    expect(view.safeBeforeCents).toBe(150_000);
    expect(view.safeAfterCents).toBe(120_000);
    expect(view.reasons).toEqual([
      "payment_method_required",
      "tax_and_shipping_unknown",
      "Hypothetical plan is conditional",
    ]);
    expect(view.timeline).toEqual([
      { date: "2026-10-24", beforeCents: 180_000, afterCents: 180_000 },
      { date: "2026-10-25", beforeCents: 150_000, afterCents: 120_000 },
    ]);
  });
});
