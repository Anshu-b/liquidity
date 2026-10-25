/**
 * Popup display fields copied from a purchase-impact body.
 */
import { describe, expect, it } from "vitest";
import { purchaseDraftSchema, purchaseImpactResultSchema } from "@/lib/contracts";
import {
  describeFunding,
  presentReason,
  viewPurchaseImpact,
} from "../../../extension/src/popup/impactView";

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
      safeToSpend: { beforeCents: 29_100, afterCents: 12_600 },
    });
    const view = viewPurchaseImpact(result);
    expect(view.verdict).toBe("Tradeoffs — existing payments stay in the picture");
    expect(view.safeToSpendMode).toBe("debit");
    expect(view.disclaimer).toBe("Hypothetical preview — no money moved or purchase placed.");
    expect(view.safeBeforeCents).toBe(29_100);
    expect(view.safeAfterCents).toBe(12_600);
    expect(view.safeBeforeCents).not.toBe(150_000);
    expect(view.reasons).toEqual([
      "Choose checking or a credit card. Nothing was applied yet.",
      "Tax and shipping are unknown. None were added.",
      "Hypothetical plan is conditional",
    ]);
    expect(view.timeline).toEqual([
      { date: "2026-10-24", beforeCents: 180_000, afterCents: 180_000 },
      { date: "2026-10-25", beforeCents: 150_000, afterCents: 120_000 },
    ]);
  });

  it("uses a shortfall verdict when a debit exceeds safe to spend", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview02",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [
        {
          id: "debit-purchase",
          label: "Debit example-merchant.test removes 30000 cents from checking on 2026-10-25.",
          verification: "estimated",
        },
      ],
      immediate: { debitCashDeltaCents: -30_000 },
      paymentTiming: { timingConfidence: "confirmed" },
      existingObligations: [],
      incrementalFundingNeededCents: 0,
      baselineForecast: [day("2026-10-24", -119_000)],
      withPurchaseForecast: [day("2026-10-24", -287_400)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: ["amount_needs_confirmation"],
      safeToSpend: { beforeCents: 29_100, afterCents: -900 },
    });
    const view = viewPurchaseImpact(result);
    expect(view.verdict).toBe("This purchase would cause a shortfall");
    expect(view.safeAfterCents).toBe(-900);
    expect(view.safeAfterCents).not.toBe(-287_400);
    expect(view.reasons).toContain("The amount needs confirmation.");
    expect(view.assumptions[0]?.label).toContain("$300.00");
    expect(view.assumptions[0]?.label).not.toContain("30000 cents");
    expect(presentReason("hypothetical_plan_is_conditional")).toMatch(/not confirmed/i);
  });

  it("shows card timing instead of a debit safe-to-spend gap", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview03",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "insufficient_data",
      assumptions: [],
      immediate: {},
      paymentTiming: {
        nextStatementDueCents: 300_000,
        projectedPurchasePayableOn: "2026-12-05",
        timingConfidence: "estimated",
      },
      existingObligations: [],
      incrementalFundingNeededCents: 0,
      baselineForecast: [day("2026-10-24", -119_000)],
      withPurchaseForecast: [day("2026-10-24", -287_400)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: ["card_available_credit_unknown"],
      safeToSpend: { beforeCents: 29_100, afterCents: 29_100 },
    });
    const view = viewPurchaseImpact(result);
    expect(view.safeToSpendMode).toBe("card");
    expect(view.verdict).toBe("Not enough information");
    expect(view.safeBeforeCents).toBe(29_100);
    expect(view.safeAfterCents).toBe(29_100);
    expect(view.safeNote).toMatch(/unchanged today/i);
    expect(view.details.join(" ")).toMatch(/issued statement stays \$3,000\.00/i);
    expect(view.details.join(" ")).toMatch(/2026-12-05/);
    expect(view.reasons.join(" ")).toMatch(/Available credit is not on file/);
  });

  it("explains a debit that stays inside safe to spend while the unfunded lane is short", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview04",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase: { ...purchase, amountCents: 10_000 },
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { debitCashDeltaCents: -10_000 },
      paymentTiming: { timingConfidence: "confirmed" },
      existingObligations: [],
      incrementalFundingNeededCents: 10_000,
      firstPotentialShortfallOn: "2026-10-29",
      baselineForecast: [day("2026-10-29", 100_000)],
      withPurchaseForecast: [
        {
          ...day("2026-10-29", 27_500),
          policyBreaches: ["checking_floor:2026-10-29:pay-alex-rent"],
        },
      ],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: 19_100 },
    });
    const view = viewPurchaseImpact(result);
    expect(view.safeBeforeCents).toBe(29_100);
    expect(view.safeAfterCents).toBe(19_100);
    expect(view.safeAfterCents).not.toBe(27_500);
    expect(view.fundingNote).toBe(
      "The unfunded forecast is short on Oct 29; this purchase adds $100.00 to that gap. Protected safe to spend above still covers this debit.",
    );
    expect(describeFunding(result)).toBe(view.fundingNote);
  });

  it("says the forecast is already short when the funded baseline is under water", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview05",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase: { ...purchase, amountCents: 10_000 },
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { debitCashDeltaCents: -10_000 },
      paymentTiming: { timingConfidence: "confirmed" },
      existingObligations: [],
      incrementalFundingNeededCents: 10_000,
      firstPotentialShortfallOn: "2026-10-29",
      baselineForecast: [day("2026-10-29", -6_250)],
      withPurchaseForecast: [day("2026-10-29", -7_250)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: 19_100 },
    });
    expect(describeFunding(result)).toBe(
      "Your forecast is already short on Oct 29; this purchase adds $100.00 to the gap.",
    );
  });
});
