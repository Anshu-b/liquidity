/**
 * Exploratory Jeronimo engine check, plus a characterization of the Alex
 * screenshot. Neither test changes the engine. Dollar amounts are integer cents.
 *
 * The Alex heading follows plan status. An infeasible plan does not say funded.
 */
import { describe, expect, it } from "vitest";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { INFEASIBLE_HEADLINE } from "@/components/demo/decision/planCopy";
import { buildLiveScreenModel } from "@/components/demo/view-model/fromEngine";
import type { LiveChrome } from "@/components/demo/state/types";
import type { ProposedChange } from "@/lib/contracts";
import {
  JERONIMO_MARKET_DROP,
  JERONIMO_PAYCHECK_DELAY_DAYS,
  JERONIMO_PURCHASE_INCREASE_CENTS,
  JERONIMO_RAISED_CHECKING_FLOOR_CENTS,
  jeronimoCardPurchase,
  jeronimoDebitPurchase,
  jeronimoNvdaPolicy,
  jeronimoPersona,
} from "@/lib/demo/jeronimo/fixture";
import { cents, isoDate, type Obligation } from "@/lib/contracts";
import { evaluateScenarioImpact, optimizeFunding, type ScenarioSnapshot } from "@/lib/finance";

function jeronimoSnapshot(withPolicy: boolean): ScenarioSnapshot {
  return {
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
    ...(withPolicy ? { assetPolicies: [jeronimoNvdaPolicy] } : {}),
  };
}

function preview(changes: ProposedChange[], withPolicy: boolean) {
  return evaluateScenarioImpact(
    jeronimoSnapshot(withPolicy),
    changes,
    jeronimoPersona.policy,
    jeronimoPersona.asOfDate,
  );
}

function report(label: string, changes: ProposedChange[], withPolicy: boolean) {
  const impact = preview(changes, withPolicy);
  const plan = impact.strategy.hypotheticalPlan;
  const line = {
    label,
    status: plan.status,
    costCents: plan.estimatedCostCents,
    breakdown: plan.costBreakdown,
    payableOn: impact.purchase?.paymentTiming.projectedPurchasePayableOn ?? null,
    affordability: impact.purchase?.affordability ?? null,
    actions: plan.actions.map(
      (action) =>
        `${action.kind} ${action.sourceId} ${action.amountCents} settles ${action.expectedSettlementOn}`,
    ),
  };
  console.log(JSON.stringify(line));
  return impact;
}

describe("Jeronimo exploratory engine check", () => {
  it("prints distinct card, sale, and debit results", () => {
    const card = report("card-nvda-protected", [jeronimoCardPurchase], true);
    const unprotected = report("card-nvda-sellable", [jeronimoCardPurchase], false);
    const debit = report("debit-nvda-protected", [jeronimoDebitPurchase], true);
    const delayed = report(
      "paycheck-delay-14",
      [jeronimoCardPurchase, { type: "payroll_delay", days: JERONIMO_PAYCHECK_DELAY_DAYS }],
      true,
    );
    const raised = report(
      "checking-floor-40000",
      [
        jeronimoCardPurchase,
        { type: "checking_floor", checkingFloorCents: JERONIMO_RAISED_CHECKING_FLOOR_CENTS },
      ],
      true,
    );
    if (jeronimoCardPurchase.type !== "purchase") {
      throw new Error("jeronimoCardPurchase must be a purchase change.");
    }
    const bigger = report(
      "purchase-400000",
      [
        {
          type: "purchase",
          paymentMethod: "credit_card",
          cardAccountId: "jeronimo-card",
          purchase: {
            ...jeronimoCardPurchase.purchase,
            amountCents: JERONIMO_PURCHASE_INCREASE_CENTS,
          },
        },
      ],
      true,
    );
    const dropped = report(
      "market-drop-0.2",
      [jeronimoCardPurchase, { type: "market_stress", dropRatio: JERONIMO_MARKET_DROP }],
      true,
    );

    const winner = card.strategy.hypotheticalPlan;
    expect(winner.status).toBe("conditional");
    expect(winner.estimatedCostCents).toBe(5_915);
    expect(winner.costBreakdown.capital_gains_tax).toBe(5_910);
    expect(winner.costBreakdown.forgone_savings_yield).toBe(5);
    expect(winner.actions.some((action) => action.sourceId.includes("nvda"))).toBe(false);
    expect(winner.actions.some((action) => action.sourceId === "jeronimo-lot-orch")).toBe(true);
    expect(winner.actions.some((action) => action.sourceId === "jeronimo-lot-drop")).toBe(true);
    expect(card.purchase?.method).toBe("credit_card");
    expect(card.purchase?.paymentTiming.projectedPurchasePayableOn).toBe("2026-11-18");
    expect(card.strategy.excludedInstruments.some((row) => row.id === "jeronimo-nvda")).toBe(true);

    expect(unprotected.strategy.hypotheticalPlan.estimatedCostCents).toBe(5);
    expect(
      unprotected.strategy.hypotheticalPlan.actions.some((action) =>
        action.sourceId.includes("nvda"),
      ),
    ).toBe(true);

    expect(debit.strategy.hypotheticalPlan.status).toBe("infeasible");
    expect(debit.strategy.hypotheticalPlan.estimatedCostCents).toBeNull();
    expect(debit.purchase?.affordability).toBe("not_safely_funded");

    expect(delayed.strategy.hypotheticalPlan.estimatedCostCents).toBe(13_115);
    expect(raised.strategy.hypotheticalPlan.estimatedCostCents).toBe(7_115);
    expect(bigger.strategy.hypotheticalPlan.estimatedCostCents).toBe(15_515);
    expect(dropped.strategy.hypotheticalPlan.estimatedCostCents).toBe(1_899);
    expect(dropped.strategy.hypotheticalPlan.riskFlags).toContain("market_drop_stress");

    const party: Obligation = {
      id: "jeronimo-party-statement",
      type: "credit_card_statement",
      title: "BJ's party",
      amountCents: cents(240_000),
      dueDate: isoDate("2026-12-18"),
      status: "upcoming",
      verified: false,
      accountId: "jeronimo-card",
    };
    const decision = optimizeFunding({
      asOfDate: jeronimoPersona.asOfDate,
      horizonDays: 60,
      accounts: jeronimoPersona.accounts,
      obligations: [...jeronimoPersona.obligations, party],
      inflows: jeronimoPersona.inflows,
      policy: jeronimoPersona.policy,
      transactions: jeronimoPersona.transactions,
      holdings: jeronimoPersona.holdings,
      properties: jeronimoPersona.properties,
      hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
      assetPolicies: [jeronimoNvdaPolicy],
      obligationIds: [...jeronimoPersona.obligations.map((row) => row.id), party.id],
      createdAt: "2026-10-24T00:00:00.000Z",
    });
    const candidates = decision.candidates.map((plan) => ({
      id: plan.id,
      status: plan.status,
      costCents: plan.estimatedCostCents,
      taxCents: plan.costBreakdown.capital_gains_tax ?? null,
      yieldCents: plan.costBreakdown.forgone_savings_yield ?? null,
      sells: [
        ...new Set(
          plan.actions
            .filter((action) => action.kind === "sell_security")
            .map((action) => action.sourceId),
        ),
      ],
    }));
    console.log(JSON.stringify({ candidates }));
    const costs = new Set(candidates.map((row) => row.costCents));
    expect(costs.has(cents(5_915))).toBe(true);
    expect(costs.has(cents(21_150))).toBe(true);
    // Identical cash signatures collapse to one infeasible candidate.
    expect(
      candidates.filter((row) => row.status === "infeasible" && row.costCents === null),
    ).toHaveLength(1);
    expect(decision.candidates.some((plan) => plan.id.includes("existing-line"))).toBe(false);
    expect(decision.candidates.some((plan) => plan.id.includes("hybrid"))).toBe(false);
  });
});

describe("Alex infeasible copy characterization", () => {
  it("does not say funded when plan v2 is infeasible after the $1,200 expense", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const created = await gateway.createSession("alex");
    if (!created.ok) throw new Error(created.message);
    const session = { sessionId: created.sessionId, sessionToken: created.sessionToken };
    const workspace = await gateway.getWorkspace(session);
    const obligationIds = workspace.snapshot.obligations.map((row) => row.id);
    const onTime = await recomputePlan(
      gateway,
      session,
      {
        obligationIds,
        horizonDays: 60,
        expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
      },
      null,
    );
    const injected = await gateway.injectScenario(
      session,
      onTime.snapshotVersion,
      "emergency_expense",
    );
    if (!injected.ok) throw new Error(injected.message);
    const planned = await recomputePlan(
      gateway,
      session,
      {
        obligationIds: [...obligationIds, "scenario-emergency-expense"],
        horizonDays: 60,
        expectedSnapshotVersion: injected.snapshotVersion,
      },
      null,
    );
    const after = await gateway.getWorkspace(session);
    const chrome: LiveChrome = {
      personaId: "alex",
      section: "autopilot",
      stressMenuOpen: false,
      helpOpen: false,
      approvalOpen: false,
      replanPulse: false,
      payrollDelayed: false,
      replanning: false,
      statusNote: null,
      emergency: true,
      decision: "pending",
      askPromptId: null,
      marketDropRecorded: false,
      assistant: null,
      jordan: {
        marketDrop: false,
        amountCents: 4_000_000,
        horizonDays: 60,
        repaymentMonths: 6,
        keepFloors: true,
        inputsDirty: false,
      },
    };
    const screen = buildLiveScreenModel({
      alex: {
        snapshot: { ...after.snapshot, requestId: "req_alex_emergency" },
        plan: { ...planned, requestId: "req_alex_emergency_plan" },
      },
      jordan: null,
      chrome,
      providers: [],
      auditEvents: after.snapshot.auditEvents,
      previousNetCents: null,
      superseded: [],
    });
    const protectedPoints =
      screen.autopilot.forecast.series.find((series) => series.id === "protected")?.points ?? [];
    const reportLine = {
      heading: screen.autopilot.heading,
      kicker: screen.autopilot.kicker,
      planLabel: screen.autopilot.planLabel,
      version: planned.plan.version,
      status: planned.plan.status,
      lowestCheckingCents: screen.autopilot.horizon.find((row) => row.label === "Lowest checking")
        ?.amount.amountCents,
      floorDetail: screen.autopilot.horizon.find((row) => row.label === "Lowest checking")?.detail,
      minProtectedCents: Math.min(...protectedPoints.map((point) => point.checkingCents)),
      strategies: screen.autopilot.strategies.map((column) => ({
        title: column.title,
        costCents: column.cost.amountCents,
        note: column.cost.note,
      })),
      approveDisabled: screen.autopilot.recommendation.approveDisabled,
      disabledReason: screen.autopilot.recommendation.disabledReason,
    };
    console.log(JSON.stringify(reportLine));

    expect(planned.plan.version).toBe(2);
    expect(planned.plan.status).toBe("infeasible");
    expect(screen.autopilot.heading.startsWith(INFEASIBLE_HEADLINE)).toBe(true);
    expect(screen.autopilot.heading).toContain("Lowest checking is $600.00");
    expect(screen.autopilot.heading).toContain("$1,000.00 floor");
    expect(screen.autopilot.heading).not.toMatch(/\b(funded|safe|approved)\b/i);
    expect(screen.autopilot.kicker).toBe("Plan v2 · infeasible");
    expect(reportLine.lowestCheckingCents).toBe(60_000);
    expect(reportLine.floorDetail).toBe("Floor $1,000.00.");
    expect(reportLine.minProtectedCents).toBe(-39_000);
    expect(screen.autopilot.strategies).toHaveLength(3);
    expect(screen.autopilot.strategies.map((column) => column.title).sort()).toEqual([
      "Checking then savings",
      "Checking then savings, protected",
      "Savings then checking",
    ]);
    expect(screen.autopilot.strategies.every((column) => column.cost.amountCents === null)).toBe(
      true,
    );
    expect(screen.autopilot.strategies.every((column) => column.cost.note === "Not computed")).toBe(
      true,
    );
    expect(screen.autopilot.recommendation.approveDisabled).toBe(true);
    expect(screen.autopilot.recommendation.disabledReason).toBe(
      "The engine marked this plan infeasible.",
    );
  });
});
