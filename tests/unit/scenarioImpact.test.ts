/**
 * Scenario evaluator. Amounts are cents. Dates are scenario-local.
 * T01–T05, T18–T20, and T29 from the experience addendum.
 */
import { describe, expect, it } from "vitest";
import { shouldApplyPreviewResponse } from "@/components/demo/scenario-lab/nonce";
import { selectForecastAccount } from "@/components/demo/timeline/series";
import {
  annualRate,
  cents,
  isoDate,
  purchaseImpactResultSchema,
  scenarioImpactSchema,
  type ProposedChange,
} from "@/lib/contracts";
import { jeronimoCardPurchase, jeronimoPersona } from "@/lib/demo/jeronimo/fixture";
import { alexPersona } from "@/lib/demo/personas";
import {
  evaluateScenarioImpact,
  FinanceError,
  toPurchaseImpactResult,
  type ScenarioSnapshot,
} from "@/lib/finance";
import { decide, delayInflow } from "@/tests/unit/support";

function alexSnapshot(): ScenarioSnapshot {
  return {
    snapshotVersion: 4,
    asOfDate: alexPersona.asOfDate,
    horizonDays: 60,
    accounts: alexPersona.accounts,
    obligations: alexPersona.obligations,
    inflows: alexPersona.inflows,
    transactions: alexPersona.transactions,
    holdings: alexPersona.holdings,
    properties: alexPersona.properties,
    hypotheticalFacilities: alexPersona.hypotheticalFacilities,
  };
}

function preview(changes: ProposedChange[] = [], snapshot: ScenarioSnapshot = alexSnapshot()) {
  return evaluateScenarioImpact(snapshot, changes, alexPersona.policy, alexPersona.asOfDate);
}

function buy(
  amountCents: number,
  purchaseOn: ReturnType<typeof isoDate>,
  paymentMethod?: "checking" | "credit_card",
  merchant = "Corner store",
): Extract<ProposedChange, { type: "purchase" }> {
  return {
    type: "purchase",
    ...(paymentMethod ? { paymentMethod } : {}),
    purchase: {
      merchant,
      siteOrigin: "https://example.com",
      amountCents,
      currency: "USD",
      amountKind: "user_entered",
      taxAndShippingIncluded: true,
      extractionMethod: "manual",
      confidence: "high",
      intendedPurchaseOn: purchaseOn,
    },
  };
}

function savingsRaised(actions: readonly { kind: string; amountCents: number }[]): number {
  return actions
    .filter((action) => action.kind === "savings_transfer")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

describe("T01 Alex untouched", () => {
  it("matches the canonical engine forecast and the $1,519 identity", () => {
    const impact = preview();
    const engine = decide(alexPersona);
    expect(scenarioImpactSchema.parse(impact).scenarioHash).toBe(impact.scenarioHash);
    expect(impact.lanes.baseline.map((day) => day.checkingClosingCents)).toEqual(
      engine.forecast.map((day) => day.checkingClosingCents),
    );
    expect(impact.lanes.baseline.map((day) => day.savingsClosingCents)).toEqual(
      engine.forecast.map((day) => day.savingsClosingCents),
    );
    expect(savingsRaised(impact.strategy.baselinePlan.actions)).toBe(151_900);
    expect(impact.strategy.baselinePlan.createdAt).toBe("2026-10-24T00:00:00.000Z");
    expect(impact.readOnly).toBe(true);
    expect(impact.strategy.persisted).toBe(false);
  });

  it("is byte-stable and does not mutate the snapshot", () => {
    const snapshot = structuredClone(alexSnapshot()) as ScenarioSnapshot;
    const policy = structuredClone(alexPersona.policy);
    const before = JSON.stringify({ snapshot, policy });
    deepFreeze(snapshot);
    deepFreeze(policy);
    const first = evaluateScenarioImpact(snapshot, [], policy, alexPersona.asOfDate);
    const second = evaluateScenarioImpact(snapshot, [], policy, alexPersona.asOfDate);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify({ snapshot, policy })).toBe(before);
  });
});

describe("T02 payroll delayed", () => {
  it("moves the expected date, keeps the protected lane, and reprices like the engine", () => {
    const untouched = preview();
    const delayed = preview([{ type: "payroll_delay", days: 8 }]);
    expect(delayed.lanes.disrupted.map((day) => day.protectedClosingCents)).toEqual(
      untouched.lanes.disrupted.map((day) => day.protectedClosingCents),
    );
    expect(delayed.lanes.disrupted.map((day) => day.conditionalClosingCents)).not.toEqual(
      untouched.lanes.disrupted.map((day) => day.conditionalClosingCents),
    );
    expect(delayed.strategy.baselineForecastHash).not.toBe(
      delayed.strategy.hypotheticalForecastHash,
    );
    const engine = decide(delayInflow(alexPersona, "alex-payroll-oct", isoDate("2026-11-07")));
    expect(savingsRaised(delayed.strategy.hypotheticalPlan.actions)).toBe(370_900);
    expect(savingsRaised(delayed.strategy.hypotheticalPlan.actions)).toBe(
      savingsRaised(engine.plan.actions),
    );
    const moved = delayed.markers.find(
      (marker) => marker.id.includes("alex-payroll-oct") && marker.lane === "disrupted",
    );
    expect(moved?.date).toBe("2026-11-07");
    expect(moved?.verification).toBe("expected");
    expect(delayed.lanes.optimized).not.toBeNull();
  });
});

describe("T03 not enough funding", () => {
  it("omits the optimized lane when the plan is infeasible", () => {
    const snapshot: ScenarioSnapshot = {
      ...alexSnapshot(),
      accounts: alexPersona.accounts.map((account) => {
        if (account.id === "alex-checking") return { ...account, balanceCents: cents(1_000) };
        if (account.id === "alex-savings") return { ...account, balanceCents: cents(200_000) };
        return account;
      }),
      inflows: [],
      obligations: [
        {
          id: "unfundable-rent",
          type: "rent",
          title: "Rent",
          amountCents: cents(500_000),
          dueDate: isoDate("2026-10-28"),
          status: "upcoming",
          verified: true,
        },
      ],
    };
    const impact = preview([], snapshot);
    expect(impact.strategy.hypotheticalPlan.status).toBe("infeasible");
    expect(impact.strategy.feasible).toBe(false);
    expect(impact.lanes.optimized).toBeNull();
    expect(impact.strategy.optimizedAvailable).toBe(false);
    expect(impact.comparison.billsCoveredOptimized).toBeNull();
  });
});

describe("T04 checking floor", () => {
  it("changes the transfer the optimizer requires", () => {
    const impact = preview([{ type: "checking_floor", checkingFloorCents: 300_000 }]);
    const engine = decide(alexPersona, { override: { checkingFloorCents: cents(300_000) } });
    expect(impact.comparison.hypotheticalRaisedCents).not.toBe(
      impact.comparison.baselineRaisedCents,
    );
    expect(savingsRaised(impact.strategy.hypotheticalPlan.actions)).toBe(
      savingsRaised(engine.plan.actions),
    );
    expect(impact.reserves.checkingFloorCents).toBe(300_000);
    expect(impact.reserves.baselineCheckingFloorCents).toBe(100_000);
  });
});

describe("T05 rapid responses", () => {
  it("keeps only the latest nonce for the version on screen", () => {
    expect(shouldApplyPreviewResponse("2", "2", 4, 4)).toBe(true);
    expect(shouldApplyPreviewResponse("2", "1", 4, 4)).toBe(false);
    expect(shouldApplyPreviewResponse("2", "2", 3, 4)).toBe(false);
  });
});

describe("open card cycle", () => {
  it("keeps a purchase on or before the close on that statement due date", () => {
    const snapshot: ScenarioSnapshot = {
      snapshotVersion: 1,
      asOfDate: jeronimoPersona.asOfDate,
      horizonDays: 60,
      accounts: jeronimoPersona.accounts,
      obligations: jeronimoPersona.obligations,
      inflows: jeronimoPersona.inflows,
      transactions: jeronimoPersona.transactions,
      holdings: jeronimoPersona.holdings,
      properties: jeronimoPersona.properties,
      hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
    };
    const impact = evaluateScenarioImpact(
      snapshot,
      [jeronimoCardPurchase],
      jeronimoPersona.policy,
      jeronimoPersona.asOfDate,
    );
    expect(impact.purchase?.applied).toBe(true);
    expect(impact.purchase?.paymentTiming.existingStatementDueCents).toBe(38_000);
    expect(impact.purchase?.paymentTiming.existingStatementUnchanged).toBe(true);
    expect(impact.purchase?.paymentTiming.projectedPurchasePayableOn).toBe("2026-11-18");
    expect(impact.purchase?.paymentTiming.timingConfidence).toBe("confirmed");
    expect(impact.purchase?.immediate.debitCashDeltaCents).toBeUndefined();
    expect(impact.assumptions.some((row) => row.id === "estimated-card-cycle-30-days")).toBe(false);
    if (jeronimoCardPurchase.type !== "purchase") {
      throw new Error("Jeronimo card purchase fixture is not a purchase change.");
    }
    const later = {
      ...jeronimoCardPurchase,
      purchase: { ...jeronimoCardPurchase.purchase, intendedPurchaseOn: isoDate("2026-10-29") },
    };
    const afterClose = evaluateScenarioImpact(
      snapshot,
      [later],
      jeronimoPersona.policy,
      jeronimoPersona.asOfDate,
    );
    expect(afterClose.purchase?.paymentTiming.projectedPurchasePayableOn).toBe("2026-12-18");
    expect(afterClose.purchase?.paymentTiming.timingConfidence).toBe("estimated");
  });
});

describe("T18 card purchase after statement close", () => {
  it("leaves the issued statement alone and schedules the purchase later", () => {
    const snapshot: ScenarioSnapshot = {
      ...alexSnapshot(),
      accounts: alexPersona.accounts.map((account) =>
        account.id === "alex-card"
          ? { ...account, statementCloseDate: isoDate("2026-10-20") }
          : account,
      ),
    };
    const impact = preview(
      [buy(25_000, isoDate("2026-10-28"), "credit_card", "Corner store")],
      snapshot,
    );
    expect(impact.purchase?.applied).toBe(true);
    expect(impact.purchase?.paymentTiming.existingStatementDueCents).toBe(300_000);
    expect(impact.purchase?.paymentTiming.existingStatementDueOn).toBe("2026-11-05");
    expect(impact.purchase?.paymentTiming.existingStatementUnchanged).toBe(true);
    expect(impact.purchase?.paymentTiming.projectedPurchasePayableOn).toBe("2026-12-05");
    expect(impact.purchase?.paymentTiming.timingConfidence).toBe("estimated");
    expect(impact.purchase?.immediate.debitCashDeltaCents).toBeUndefined();
  });
});

describe("T19 card available credit", () => {
  it("rejects the card method instead of assuming capacity", () => {
    const snapshot: ScenarioSnapshot = {
      ...alexSnapshot(),
      accounts: alexPersona.accounts.map((account) =>
        account.id === "alex-card" ? { ...account, availableCreditCents: cents(1_000) } : account,
      ),
    };
    const purchase = buy(25_000, isoDate("2026-10-28"), "credit_card");
    const denied = preview([purchase], snapshot);
    const clean = preview([], snapshot);
    expect(denied.purchase?.applied).toBe(false);
    expect(denied.purchase?.cardCapacity).toBe("insufficient");
    expect(denied.purchase?.rejectionReasons).toContain("card_available_credit_insufficient");
    expect(denied.purchase?.paymentTiming.existingStatementDueCents).toBe(300_000);
    expect(denied.lanes.disrupted.map((day) => day.checkingClosingCents)).toEqual(
      clean.lanes.disrupted.map((day) => day.checkingClosingCents),
    );
  });
});

describe("T20 debit versus credit", () => {
  it("moves checking immediately for debit and once later for a card, never twice", () => {
    const snapshot: ScenarioSnapshot = {
      ...alexSnapshot(),
      accounts: alexPersona.accounts.map((account) =>
        account.id === "alex-card"
          ? {
              ...account,
              statementCloseDate: isoDate("2026-10-20"),
              availableCreditCents: cents(500_000),
            }
          : account,
      ),
    };
    const on = isoDate("2026-10-28");
    const amount = 20_000;
    const base = preview([], snapshot);
    const debit = preview([buy(amount, on, "checking")], snapshot);
    const credit = preview([buy(amount, on, "credit_card")], snapshot);
    const debitDelta = delta(debit, base);
    const creditDelta = delta(credit, base);
    const purchaseIndex = base.lanes.disrupted.findIndex((day) => day.date === on);
    expect(debitDelta[purchaseIndex]).toBe(-amount);
    expect(debitDelta.slice(0, purchaseIndex).every((value) => value === 0)).toBe(true);
    expect(debitDelta.slice(purchaseIndex).every((value) => value === -amount)).toBe(true);
    expect(creditDelta[purchaseIndex]).toBe(0);
    expect(creditDelta.every((value) => value === 0 || value === -amount)).toBe(true);
    expect(creditDelta.some((value) => value === -amount)).toBe(true);
    expect(credit.purchase?.immediate.debitCashDeltaCents).toBeUndefined();
    expect(debit.purchase?.immediate.debitCashDeltaCents).toBe(-amount);
    expect(credit.purchase?.immediate.cardAvailableCreditDeltaCents).toBe(-amount);
  });
});

describe("T29 account switch", () => {
  it("reads checking and savings from the same server row and floor", () => {
    const impact = preview();
    const day = impact.lanes.baseline[0];
    expect(day).toBeDefined();
    if (!day) return;
    const checking = selectForecastAccount(day, "checking", impact.reserves);
    const savings = selectForecastAccount(day, "savings", impact.reserves);
    expect(checking.date).toBe(day.date);
    expect(savings.date).toBe(day.date);
    expect(checking.amountCents).toBe(day.checkingClosingCents);
    expect(savings.amountCents).toBe(day.savingsClosingCents);
    expect(checking.floorCents).toBe(100_000);
    expect(savings.floorCents).toBe(200_000);
    expect(checking.amountCents).not.toBe(savings.amountCents);
  });
});

describe("scenario rejections", () => {
  it("rejects a second purchase, a bad date, and an unconfigured facility invention", () => {
    expect(() =>
      preview([
        buy(100, isoDate("2026-10-28"), "checking"),
        buy(100, isoDate("2026-10-29"), "checking"),
      ]),
    ).toThrow(FinanceError);
    expect(() =>
      preview([{ type: "market_stress", dropRatio: 0.25 } as unknown as ProposedChange]),
    ).toThrow(FinanceError);
    const apr = preview([
      { type: "borrowing_apr", annualRate: annualRate(0.11), accountId: "alex-checking" },
    ]);
    expect(apr.warnings).toContain("borrowing_apr_not_configured");
    expect(
      apr.strategy.hypotheticalPlan.actions.every(
        (action) => !action.kind.startsWith("hypothetical_"),
      ),
    ).toBe(true);
  });
});

describe("purchase impact result", () => {
  it("echoes the PurchaseDraft and the checking cash delta", () => {
    const change = buy(20_000, isoDate("2026-10-28"), "checking");
    const impact = preview([change]);
    const result = toPurchaseImpactResult(impact, "req-purchase-1");
    expect(purchaseImpactResultSchema.parse(result)).toBeTruthy();
    expect(result.purchase).toEqual(change.purchase);
    expect(result.requestId).toBe("req-purchase-1");
    expect(result.workspaceVersion).toBe(impact.snapshotVersion);
    expect(result.immediate.debitCashDeltaCents).toBe(-20_000);
    expect(result.safeToSpend.beforeCents).toBe(impact.safeToSpend.beforeCents);
    expect(impact.safeToSpend.beforeCents).toBe(29_100);
    expect(result.immediate.cardAvailableCreditDeltaCents).toBeUndefined();
    expect(result.affordability).toBe(impact.purchase?.affordability);
    expect(result.candidateSummaries[0]?.reasonCode).toBeUndefined();
    expect(result.withPurchaseForecast.length).toBeLessThanOrEqual(120);
    expect(JSON.stringify(toPurchaseImpactResult(impact, "req-purchase-1"))).toBe(
      JSON.stringify(result),
    );
  });

  it("leaves cash unchanged when the payment method is omitted", () => {
    const open = preview([buy(20_000, isoDate("2026-10-28"))]);
    const clean = preview([]);
    expect(open.purchase?.applied).toBe(false);
    expect(open.purchase?.affordability).toBe("insufficient_data");
    expect(open.purchase?.rejectionReasons).toContain("payment_method_required");
    expect(open.lanes.disrupted.map((day) => day.checkingClosingCents)).toEqual(
      clean.lanes.disrupted.map((day) => day.checkingClosingCents),
    );
    const result = toPurchaseImpactResult(open, "req-purchase-2");
    expect(result.immediate.debitCashDeltaCents).toBeUndefined();
    expect(result.warningCodes).toContain("payment_method_required");
  });

  it("truncates a 180-day forecast to the extension limit", () => {
    const snapshot: ScenarioSnapshot = { ...alexSnapshot(), horizonDays: 180 };
    const impact = preview([buy(20_000, isoDate("2026-10-28"), "checking")], snapshot);
    expect(impact.lanes.disrupted.length).toBeGreaterThan(120);
    const result = toPurchaseImpactResult(impact, "req-purchase-3");
    expect(result.baselineForecast).toHaveLength(120);
    expect(result.withPurchaseForecast).toHaveLength(120);
    expect(result.warningCodes).toContain("forecast_truncated");
  });
});

function delta(next: ReturnType<typeof preview>, base: ReturnType<typeof preview>): number[] {
  return next.lanes.disrupted.map(
    (day, index) =>
      day.checkingClosingCents - (base.lanes.disrupted[index]?.checkingClosingCents ?? 0),
  );
}

function deepFreeze(value: unknown): void {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
}
