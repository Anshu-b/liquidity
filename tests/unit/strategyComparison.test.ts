/**
 * @module
 * T08 and T09. Rejected reasons trace to feasibility, and NVDA is never eligible.
 */
import { describe, expect, it } from "vitest";
import { alexPersona, jordanPersona } from "@/lib/demo";
import {
  assetPolicySchema,
  fundingPlanSchema,
  holdingSchema,
  NO_FEASIBLE_STRATEGY,
  type FundingPlan,
} from "@/lib/contracts";
import { compareStrategyCandidates } from "@/lib/finance";
import { decide, toOptimizeInput } from "@/tests/unit/support";

const NVDA_POLICY = assetPolicySchema.parse({
  id: "policy-nvda",
  sessionId: "sess-nvda",
  scope: "holding",
  holdingId: "jordan-holding-nvda",
  instrumentKey: "US_EQUITY:NVDA",
  instrumentKind: "stock",
  rule: "never_sell",
  collateralDisposition: "exclude",
  enabled: true,
  createdBy: "user",
  confirmedAt: "2026-10-24T00:00:00.000Z",
  createdAt: "2026-10-24T00:00:00.000Z",
  updatedAt: "2026-10-24T00:00:00.000Z",
  version: 1,
});

describe("T08 explainability reasons", () => {
  it("ties a rejected hypothetical facility to the feasibility sentence", () => {
    const decision = decide(jordanPersona);
    const probe = hypotheticalProbe(decision.plan);
    const comparison = compareStrategyCandidates({
      decision: { ...decision, candidates: [...decision.candidates, probe] },
      snapshot: toOptimizeInput(jordanPersona),
    });
    const rejected = comparison.rejected.find((row) => row.candidateId === probe.id);
    expect(rejected?.reasonCodes).toContain("unapproved_credit");
    expect(rejected?.facts.some((fact) => fact.includes("Hypothetical financing"))).toBe(true);
    expect(comparison.eligible.some((row) => row.candidateId === probe.id)).toBe(false);
    for (const row of [...comparison.eligible, ...comparison.rejected]) {
      if (row.estimatedCostCents === null) {
        expect(row.costBreakdown).toEqual({});
        continue;
      }
      const sum = Object.values(row.costBreakdown).reduce((total, cents) => total + cents, 0);
      expect(sum).toBe(row.estimatedCostCents);
    }
  });

  it("uses the fixed headline when every candidate fails", () => {
    const decision = decide(jordanPersona);
    const probe = hypotheticalProbe(decision.plan);
    const comparison = compareStrategyCandidates({
      decision: {
        ...decision,
        plan: probe,
        candidates: [probe],
        excludedInstruments: [],
      },
      snapshot: toOptimizeInput(jordanPersona),
    });
    expect(comparison.infeasible).toBe(true);
    expect(comparison.eligible).toEqual([]);
    expect(comparison.recommendedId).toBeNull();
    expect(comparison.headline).toBe(NO_FEASIBLE_STRATEGY);
    expect(comparison.headline).toBe("No feasible strategy under these constraints");
  });

  it("keeps Alex and Jordan cost lines equal to the server total", () => {
    for (const persona of [alexPersona, jordanPersona]) {
      const decision = decide(persona);
      const comparison = compareStrategyCandidates({
        decision,
        snapshot: toOptimizeInput(persona),
      });
      expect(comparison.eligible.length).toBeGreaterThan(0);
      expect(comparison.eligible.length).toBeLessThanOrEqual(5);
      const recommended = comparison.eligible[0];
      expect(recommended?.candidateId).toBe(decision.plan.id);
      expect(recommended?.estimatedCostCents).toBe(decision.plan.estimatedCostCents);
      for (const row of comparison.eligible) {
        expect(row.saleInstrumentKeys).not.toContain("US_EQUITY:NVDA");
        if (row.estimatedCostCents === null) continue;
        const sum = Object.values(row.costBreakdown).reduce((total, cents) => total + cents, 0);
        expect(sum).toBe(row.estimatedCostCents);
      }
    }
  });
});

describe("T09 protected NVDA", () => {
  it("does not list a never_sell NVDA sale as eligible", () => {
    const base = jordanPersona.holdings[0];
    if (!base) throw new Error("Jordan seed has no holding.");
    const nvda = holdingSchema.parse({
      ...base,
      id: "jordan-holding-nvda",
      assetKind: "stock",
      symbol: "NVDA",
      units: "10",
      unitPriceCents: 10_000,
      estimatedMarketValueCents: 100_000,
      lots: [
        {
          id: "jordan-lot-nvda",
          acquiredOn: "2024-01-15",
          quantity: "10",
          remainingCostBasisCents: 80_000,
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
    });
    const snapshot = toOptimizeInput(jordanPersona, {
      holdings: [...jordanPersona.holdings, nvda],
      assetPolicies: [NVDA_POLICY],
    });
    const decision = decide(jordanPersona, {
      holdings: snapshot.holdings,
      assetPolicies: [NVDA_POLICY],
    });
    const probe = fundingPlanSchema.parse({
      ...structuredClone(decision.plan),
      id: "probe-sell-nvda",
      actions: [
        {
          id: "probe-nvda-leg",
          kind: "sell_security",
          sourceId: "jordan-lot-nvda",
          amountCents: 50_000,
          effectiveOn: decision.plan.asOfDate,
          expectedSettlementOn: decision.plan.asOfDate,
          approvalRequired: true,
          scenarioOnly: true,
        },
      ],
    });
    const comparison = compareStrategyCandidates({
      decision: { ...decision, candidates: [...decision.candidates, probe] },
      snapshot,
    });
    const texts = [...comparison.eligible, ...comparison.rejected].flatMap((row) => [
      row.label,
      ...row.saleInstrumentKeys,
      ...row.facts,
    ]);
    for (const row of comparison.eligible) {
      expect(row.saleInstrumentKeys).not.toContain("US_EQUITY:NVDA");
      expect(row.label.toUpperCase()).not.toContain("NVDA");
      expect(row.composition.some((leg) => leg.sourceId === "jordan-lot-nvda")).toBe(false);
    }
    const rejected = comparison.rejected.find((row) => row.candidateId === "probe-sell-nvda");
    expect(rejected?.eligible).toBe(false);
    expect(rejected?.reasonCodes).toContain("blocked_by_policy");
    expect(texts.some((text) => text.includes("US_EQUITY:NVDA"))).toBe(true);
  });
});

function hypotheticalProbe(plan: FundingPlan): FundingPlan {
  return fundingPlanSchema.parse({
    ...structuredClone(plan),
    id: "probe-hypothetical-heloc",
    status: "infeasible",
    actions: [
      ...plan.actions,
      {
        id: "probe-heloc-draw",
        kind: "hypothetical_heloc",
        sourceId: "jordan-heloc-hypothetical",
        amountCents: 100,
        effectiveOn: plan.asOfDate,
        expectedSettlementOn: plan.asOfDate,
        approvalRequired: true,
        scenarioOnly: true,
      },
    ],
  });
}
