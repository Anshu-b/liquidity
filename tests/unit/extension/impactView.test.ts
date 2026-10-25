/**
 * Popup display fields copied from a purchase-impact body.
 */
import { describe, expect, it } from "vitest";
import {
  purchaseDraftSchema,
  purchaseImpactResultSchema,
  strategyComparisonSchema,
} from "@/lib/contracts";
import { fundingAnalysisSchema } from "@/lib/contracts/fundingAnalysis";
import {
  decisionClaimsSettledSuccess,
  evidenceCopy,
  formatPopupDate,
  needsAlternatePreview,
  openDecisionCopy,
  presentReason,
  viewPurchaseImpact,
  visibleNotes,
  withAlternateOption,
  describeFunding,
} from "../../../extension/src/popup/impactView";
import { parsePurchaseImpact } from "../../../extension/src/popup/impactParse";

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
    expect(view.verdict).toBe("Existing bills still count");
    expect(view.affordAnswer).toMatch(/not as a simple yes/i);
    expect(view.checkoutLabel).toBe("Debit from checking");
    expect(view.sourceOfFunds).toMatch(/checking/i);
    expect(view.safeToSpendMode).toBe("debit");
    expect(view.disclaimer).toBe("Hypothetical preview — no money moved or purchase placed.");
    expect(view.safeBeforeCents).toBe(29_100);
    expect(view.safeAfterCents).toBe(12_600);
    expect(view.safeBeforeCents).not.toBe(150_000);
    expect(view.figureLabel).toBe("Cash set aside for bills");
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
    expect(view.reasons).toEqual([
      "Choose checking or a credit card. Nothing was applied yet.",
      "Tax and shipping are unknown. None were added.",
      "The modeled plan depends on money that is not confirmed yet.",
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
    expect(view.verdict).toBe("More than the cash set aside");
    expect(view.affordAnswer).toMatch(/larger than the cash set aside/i);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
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
    expect(view.checkoutLabel).toBe("Credit card");
    expect(view.sourceOfFunds).toMatch(/later card bill/i);
    expect(view.payAnswer).toMatch(/not the source of funds/i);
    expect(view.timingAnswer).toMatch(/Nothing leaves checking today/i);
    expect(view.timingAnswer).toMatch(/next statement/i);
    expect(view.payAnswer).toMatch(/later statement/i);
    expect(view.details.join(" ")).toMatch(/issued statement stays \$3,000\.00/i);
    expect(view.details.join(" ")).toMatch(/Dec 5/);
    expect(view.reasons.join(" ")).toMatch(/Available credit is not on file/);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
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
      "The unfunded forecast is short on Oct 29; this purchase adds $100.00 to that gap. The cash set aside for bills above still covers this debit.",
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

  it("says a covered purchase fits without calling it funded", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview06",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "covered",
      assumptions: [],
      immediate: { debitCashDeltaCents: -10_000 },
      paymentTiming: { timingConfidence: "confirmed" },
      existingObligations: [],
      incrementalFundingNeededCents: 0,
      baselineForecast: [day("2026-10-24", 180_000)],
      withPurchaseForecast: [day("2026-10-24", 170_000)],
      candidateSummaries: [
        {
          id: "plan-1",
          title: "Hypothetical plan is feasible",
          feasible: true,
          estimatedCostCents: 0,
        },
      ],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: 19_100 },
    });
    const view = viewPurchaseImpact(result);
    expect(view.verdict).toBe("This fits");
    expect(view.figureLabel).toBe("Safe to spend");
    expect(view.payAnswer).toMatch(/feasible plan is on file/i);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
  });

  it("reads an additive purchase-impact body and does not repeat a funded claim the comparison rejected", () => {
    const current = purchaseImpactResultSchema.parse({
      requestId: "req_preview07",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [],
      immediate: {},
      paymentTiming: {
        nextStatementDueCents: 300_000,
        projectedPurchasePayableOn: "2026-12-05",
        timingConfidence: "estimated",
      },
      existingObligations: [],
      incrementalFundingNeededCents: 0,
      baselineForecast: [day("2026-10-24", 100_000)],
      withPurchaseForecast: [day("2026-10-24", 100_000)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: ["card_available_credit_unknown"],
      safeToSpend: { beforeCents: 29_100, afterCents: 29_100 },
    });
    const parsed = parsePurchaseImpact({
      ...current,
      adapterNote: "ignored",
      recommendation: "This plan is funded.",
      strategyComparison: {
        recommendedId: null,
        eligible: [],
        rejected: [],
        infeasible: true,
        headline: "No feasible strategy under these constraints",
        preferenceNote: "Lower modeled cost comes first.",
        rankingPolicy: ["feasibility"],
        omittedFeasibleCount: 0,
      },
    });
    expect(parsed?.result.safeToSpend).toEqual(current.safeToSpend);
    expect(parsed?.extras.strategyComparison?.infeasible).toBe(true);
    const view = viewPurchaseImpact(parsed!.result, parsed!.extras);
    expect(view.verdict).toBe("Does not fit");
    expect(view.checkoutLabel).toBe("Credit card");
    expect(view.payAnswer).toMatch(/No feasible strategy under these constraints/);
    expect(view.payAnswer).not.toMatch(/\bfunded\b/);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
  });

  it("shows a later-bill recommendation without turning a sale into the checkout method", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview08",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { cardAvailableCreditDeltaCents: -30_000 },
      paymentTiming: {
        projectedPurchasePayableOn: "2026-12-05",
        timingConfidence: "estimated",
      },
      existingObligations: [],
      incrementalFundingNeededCents: null,
      baselineForecast: [day("2026-10-24", 100_000)],
      withPurchaseForecast: [day("2026-10-24", 100_000)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: 29_100 },
    });
    const view = viewPurchaseImpact(result, {
      strategyComparison: strategyComparisonSchema.parse({
        recommendedId: "sale-1",
        eligible: [
          {
            candidateId: "sale-1",
            label: "Sell eligible shares",
            eligible: true,
            rank: 1,
            reasonCodes: [],
            facts: ["This option uses shares that are not protected."],
            estimatedCostCents: 1_700,
            costBreakdown: {},
            composition: [],
            saleInstrumentKeys: ["US_EQUITY:SCN"],
            settlementConfidence: "modeled",
            dependsOnExpectedIncome: false,
            policyRestricted: false,
          },
        ],
        rejected: [],
        infeasible: false,
        headline: "Sell eligible shares",
        preferenceNote: "Lower modeled cost comes first.",
        rankingPolicy: ["feasibility"],
        omittedFeasibleCount: 0,
      }),
      recommendation: null,
      fundingAnalysis: null,
    });
    expect(view.checkoutLabel).toBe("Credit card");
    expect(view.payAnswer).toMatch(/not the source of funds/);
    expect(view.payAnswer).toMatch(/Recommended way to cover the later bill: Sell eligible shares/);
    expect(view.payAnswer).toMatch(/\$17\.00/);
    expect(view.timingAnswer).toMatch(/Nothing leaves checking today/);
    expect(view.timingAnswer).toMatch(/Available credit drops by \$300\.00 now/);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
  });

  it("uses a funding analysis for the decision and keeps card checkout separate from later money", () => {
    const current = purchaseImpactResultSchema.parse({
      requestId: "req_preview09",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { cardAvailableCreditDeltaCents: -30_000 },
      paymentTiming: {
        nextStatementDueCents: 300_000,
        projectedPurchasePayableOn: "2026-12-05",
        timingConfidence: "estimated",
      },
      existingObligations: [],
      incrementalFundingNeededCents: null,
      baselineForecast: [day("2026-10-24", 100_000)],
      withPurchaseForecast: [day("2026-10-24", 100_000)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: 29_100 },
    });
    const parsed = parsePurchaseImpact({
      ...current,
      recommendation: "This plan is funded.",
      fundingAnalysis: cardThenFund({
        status: "feasible",
        recommendedCandidateId: "card-now",
        feasible: true,
      }),
    });
    expect(parsed?.result.purchase.amountCents).toBe(current.purchase.amountCents);
    expect(parsed?.extras.fundingAnalysis?.status).toBe("feasible");
    const view = viewPurchaseImpact(parsed!.result, parsed!.extras);
    expect(view.verdict).toBe("This fits");
    expect(view.checkoutLabel).toBe("Credit card");
    expect(view.sourceOfFunds).toMatch(/Savings/);
    expect(view.sourceOfFunds).toMatch(/only how you pay at checkout/i);
    expect(view.payAnswer).toMatch(
      /Recommended way to cover the later bill: Card now, savings later/,
    );
    expect(view.payAnswer).toMatch(/\$0\.00/);
    expect(view.timingAnswer).toMatch(/Nothing leaves checking today/);
    expect(view.timingAnswer).toMatch(/Later, on Dec 5, Savings covers/);
    expect(view.payAnswer).not.toMatch(/\bfunded\b/);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
    expect(view.alternatives.join(" ")).not.toMatch(/insufficient_liquidity/);

    const blocked = parsePurchaseImpact({
      ...current,
      recommendation: "This plan is funded.",
      fundingAnalysis: cardThenFund({
        status: "infeasible",
        recommendedCandidateId: null,
        feasible: false,
      }),
    });
    const blockedView = viewPurchaseImpact(blocked!.result, blocked!.extras);
    expect(blockedView.verdict).toBe("Does not fit");
    expect(blockedView.payAnswer).toMatch(/No feasible strategy under these constraints/);
    expect(blockedView.payAnswer).not.toMatch(/\bfunded\b/);
    expect(decisionClaimsSettledSuccess(blockedView)).toBe(false);
    expect(blockedView.alternatives.join(" ")).toMatch(/not enough cash before the bill/i);
    expect(blockedView.alternatives.join(" ")).not.toMatch(/insufficient_liquidity/);
  });

  it("keeps debit wording when a card analysis arrives for a checking preview", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview10",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase,
      affordability: "tradeoffs",
      assumptions: [],
      immediate: { debitCashDeltaCents: -30_000 },
      paymentTiming: { timingConfidence: "estimated" },
      existingObligations: [],
      incrementalFundingNeededCents: null,
      baselineForecast: [day("2026-10-24", 100_000)],
      withPurchaseForecast: [day("2026-10-24", 70_000)],
      candidateSummaries: [],
      rejectionReasons: [],
      warningCodes: [],
      safeToSpend: { beforeCents: 29_100, afterCents: -900 },
    });
    const view = viewPurchaseImpact(result, {
      strategyComparison: null,
      recommendation: "Checking is unchanged.",
      fundingAnalysis: cardThenFund({
        status: "feasible",
        recommendedCandidateId: "card-now",
        feasible: true,
      }),
    });
    expect(view.checkoutLabel).toBe("Debit from checking");
    expect(view.sourceOfFunds).toMatch(/same/);
    expect(view.timingAnswer).toMatch(/Checking drops by \$300\.00/);
    expect(view.timingAnswer).not.toMatch(/Nothing leaves checking today/);
    expect(view.payAnswer).not.toMatch(/unchanged/i);
    expect(view.payAnswer).not.toMatch(/Recommended way to pay/);
    expect(decisionClaimsSettledSuccess(view)).toBe(false);
  });

  it("does not recommend a way to pay when the debit is infeasible, and it does not show ISO dates", () => {
    const result = purchaseImpactResultSchema.parse({
      requestId: "req_preview11",
      workspaceVersion: 2,
      scenarioHash: "abc12345",
      asOfDate: "2026-10-24",
      purchase: { ...purchase, merchant: "bestbuy.com", amountCents: 219_999 },
      affordability: "tradeoffs",
      assumptions: [
        {
          id: "debit-purchase",
          label:
            "Debit bestbuy.com removes 219999 cents from checking on 2026-10-25 and does not create a card bill.",
          verification: "confirmed",
        },
        {
          id: "tax-unknown",
          label:
            "The reviewed amount does not say whether tax and shipping are included. None were added.",
          verification: "confirmed",
        },
      ],
      immediate: { debitCashDeltaCents: -219_999 },
      paymentTiming: {
        projectedPurchasePayableOn: "2026-10-25",
        timingConfidence: "confirmed",
      },
      existingObligations: [
        { id: "rent", amountCents: 142_500, dueDate: "2026-11-02", title: "Rent" },
      ],
      incrementalFundingNeededCents: 139_999,
      firstPotentialShortfallOn: "2026-10-25",
      baselineForecast: [day("2026-10-25", 29_100)],
      withPurchaseForecast: [day("2026-10-25", -190_899)],
      candidateSummaries: [
        {
          id: "plan-infeasible",
          title: "Hypothetical plan is infeasible",
          feasible: false,
          estimatedCostCents: null,
        },
        {
          id: "savings-then-checking",
          title: "Savings then checking",
          feasible: false,
          estimatedCostCents: null,
        },
        {
          id: "checking-then-savings",
          title: "Checking then savings",
          feasible: false,
          estimatedCostCents: null,
        },
      ],
      rejectionReasons: [],
      warningCodes: ["tax_and_shipping_unknown"],
      safeToSpend: { beforeCents: 29_100, afterCents: -190_899 },
    });
    const view = viewPurchaseImpact(result);
    const decision = openDecisionCopy(view);
    const evidence = evidenceCopy(view);
    expect(view.recommendPay).toBe(false);
    expect(view.infeasible).toBe(true);
    expect(needsAlternatePreview(result)).toBe(true);
    expect(decision).not.toMatch(/Recommended way to pay/);
    expect(decision).toMatch(/You're \$1,908\.99 short of what you need for bills by Oct 25\./);
    expect(view.candidateNotes).toEqual([
      "Moving savings into checking first would still leave you $1,908.99 short.",
      "Using checking before savings would still leave you $1,908.99 short.",
    ]);
    expect(decision).not.toMatch(/Savings then checking/);
    expect(evidence).not.toMatch(/Savings then checking/);
    expect(`${decision}\n${evidence}`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(`${decision}\n${evidence}`).not.toMatch(/\bcents\b/);
    expect(view.bills[0]?.line).toBe("Rent · $1,425.00 · Nov 2");
    expect(formatPopupDate("2026-11-02")).toBe("Nov 2");
    expect(formatPopupDate("2026-10-25")).toBe("Oct 25");
    expect(visibleNotes(view).join(" ")).not.toMatch(/tax and shipping/i);
    expect(view.assumptions[0]?.label).toMatch(/\$2,199\.99/);
    expect(view.assumptions[0]?.label).toMatch(/Oct 25/);

    const card = viewPurchaseImpact(
      purchaseImpactResultSchema.parse({
        ...result,
        affordability: "covered",
        immediate: { cardAvailableCreditDeltaCents: -219_999 },
        candidateSummaries: [
          {
            id: "card-now",
            title: "Hypothetical plan is feasible",
            feasible: true,
            estimatedCostCents: 0,
          },
        ],
        safeToSpend: { beforeCents: 29_100, afterCents: 29_100 },
      }),
      {
        strategyComparison: null,
        recommendation: null,
        fundingAnalysis: cardThenFund({
          status: "feasible",
          recommendedCandidateId: "card-now",
          feasible: true,
        }),
      },
    );
    const compared = withAlternateOption(view, card);
    expect(compared.recommendPay).toBe(false);
    expect(compared.betterOption).toMatch(/Pay by credit card/);
    expect(compared.betterOption).toMatch(/Card now, savings later/);
    expect(compared.betterOption).toMatch(/\$0\.00/);
    expect(openDecisionCopy(compared)).not.toMatch(/Recommended way to pay/);
    expect(openDecisionCopy(compared)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

function cardThenFund(input: {
  status: "feasible" | "needs_approval" | "infeasible";
  recommendedCandidateId: string | null;
  feasible: boolean;
}) {
  return fundingAnalysisSchema.parse({
    asOfDate: "2026-10-24",
    purchaseAmountCents: 30_000,
    merchant: "example-merchant.test",
    status: input.status,
    recommendedCandidateId: input.recommendedCandidateId,
    candidates: [
      {
        id: "card-now",
        kind: "card_then_fund",
        label: "Card now, savings later",
        feasible: input.feasible,
        rejectionReasons: input.feasible
          ? []
          : [{ code: "insufficient_liquidity", text: "There is not enough cash before the bill." }],
        costs: {
          interestCents: 0,
          shortTermTaxCents: null,
          longTermTaxCents: null,
          combinedTaxCents: null,
          feesCents: 0,
          forgoneYieldCents: 0,
          totalCents: input.feasible ? 0 : null,
          totalUnavailableReason: input.feasible ? null : "No modeled cost was returned.",
        },
        checkoutMethod: "card",
        flows: [
          {
            id: "flow-checkout",
            fromNode: "card",
            toNode: "purchase",
            amountCents: 30_000,
            date: "2026-10-25",
            phase: "checkout",
            costCents: 0,
            constraintIds: [],
          },
          {
            id: "flow-later",
            fromNode: "savings",
            toNode: "statement",
            amountCents: 30_000,
            date: "2026-12-05",
            phase: "later",
            costCents: 0,
            constraintIds: [],
          },
        ],
        lowestBalance: { accountId: "checking", cents: 45_000, date: "2026-10-25" },
        floorViolations: [],
        portfolioImpact: {
          soldInstrumentKeys: [],
          protectedInstrumentKeys: [],
          illustrativeGainCents: null,
          notes: [],
        },
      },
    ],
    nodes: [
      { id: "checking", kind: "checking", label: "Checking", locked: false, balanceCents: 45_000 },
      { id: "card", kind: "card", label: "Credit card", locked: false, balanceCents: 200_000 },
      { id: "savings", kind: "savings", label: "Savings", locked: false, balanceCents: 60_000 },
      {
        id: "purchase",
        kind: "purchase",
        label: "Group dinner for about 10",
        locked: false,
        balanceCents: 30_000,
      },
      {
        id: "statement",
        kind: "statement",
        label: "Card bill",
        locked: false,
        balanceCents: 30_000,
      },
    ],
    timeline: {
      checkingFloorCents: 100_000,
      savingsFloorCents: 0,
      baseline: [{ date: "2026-10-24", checkingClosingCents: 45_000, savingsClosingCents: 60_000 }],
      withPurchase: [
        { date: "2026-10-24", checkingClosingCents: 45_000, savingsClosingCents: 60_000 },
      ],
      withPlan: input.feasible
        ? [{ date: "2026-10-24", checkingClosingCents: 45_000, savingsClosingCents: 30_000 }]
        : [],
      markers: [],
    },
    policiesApplied: [],
    debug: {
      engineVersion: "test",
      planIds: [],
      candidateIds: ["card-now"],
      forecastHash: null,
      obligationIds: [],
    },
  });
}
