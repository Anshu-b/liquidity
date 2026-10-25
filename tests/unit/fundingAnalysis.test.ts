/**
 * @module
 * Jeronimo funding analysis. Amounts are integer cents from the engine.
 */
import { isoDate } from "@/lib/contracts";
import { fundingAnalysisSchema } from "@/lib/contracts/fundingAnalysis";
import {
  JERONIMO_PAYCHECK_DELAY_DAYS,
  JERONIMO_PURCHASE_INCREASE_CENTS,
  JERONIMO_RAISED_CHECKING_FLOOR_CENTS,
  jeronimoNvdaPolicy,
  jeronimoPersona,
  jeronimoPurchase,
} from "@/lib/demo/jeronimo/fixture";
import { addCalendarDays, analyzeFunding, buildFundingAnalysis } from "@/lib/finance";
import type { ScenarioSnapshot } from "@/lib/finance";
import { runJeronimoAnalysis, runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { describe, expect, it } from "vitest";

function snapshot(): ScenarioSnapshot {
  return {
    snapshotVersion: 1,
    asOfDate: jeronimoPersona.asOfDate,
    horizonDays: 60,
    previewHorizonDays: 60,
    accounts: jeronimoPersona.accounts,
    obligations: jeronimoPersona.obligations,
    inflows: jeronimoPersona.inflows,
    transactions: jeronimoPersona.transactions,
    holdings: jeronimoPersona.holdings,
    assetPolicies: [jeronimoNvdaPolicy],
    properties: jeronimoPersona.properties,
    hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
  };
}

function card() {
  return analyzeFunding(
    snapshot(),
    jeronimoPersona.policy,
    jeronimoPurchase,
    {},
    "card",
    "jeronimo-card",
  );
}

describe("Jeronimo card analysis", () => {
  it("parses, recommends a card funding plan, and keeps NVDA unsold", () => {
    const report = card();
    expect(fundingAnalysisSchema.parse(report.analysis)).toBeTruthy();
    const analysis = report.analysis;
    expect(analysis.status).toBe("needs_approval");
    expect(analysis.recommendedCandidateId).toBeTruthy();
    const recommended = analysis.candidates.find(
      (row) => row.id === analysis.recommendedCandidateId,
    );
    expect(recommended?.feasible).toBe(true);
    expect(recommended?.kind).toBe("card_then_fund");
    expect(recommended?.costs.totalCents).toEqual(expect.any(Number));
    expect(recommended?.portfolioImpact.soldInstrumentKeys).not.toContain("US_EQUITY:NVDA");
    expect(analysis.policiesApplied.map((row) => row.instrumentKey)).toContain("US_EQUITY:NVDA");
    expect(recommended?.portfolioImpact.protectedInstrumentKeys).toContain("US_EQUITY:NVDA");
    expect(
      recommended?.portfolioImpact.notes.some((note) => note.includes("POLICY_ASSET_PROTECTED")),
    ).toBe(true);
    expect(analysis.timeline.withPlan.length).toBeGreaterThan(0);
    expect(analysis.timeline.baseline.length).toBeGreaterThan(0);
    expect(analysis.timeline.withPurchase.length).toBeGreaterThan(0);
    const purchaseStatement = analysis.timeline.markers.find(
      (marker) =>
        marker.kind === "statement" && marker.amountCents === jeronimoPurchase.amountCents,
    );
    expect(purchaseStatement?.date).toBe("2026-11-18");
    expect(report.headline).not.toMatch(/\bfunded\b/i);
    expect(report.headline).not.toMatch(/\bapproved\b/i);
    expect(report.lifecycle).toBe("hypothetical");
  });

  it("keeps cash rows infeasible and does not recommend the short-term lot", () => {
    const { analysis } = card();
    const cash = analysis.candidates.filter((row) => row.kind === "cash");
    expect(cash.length).toBeGreaterThan(0);
    for (const row of cash) {
      expect(row.feasible).toBe(false);
      expect(row.costs.totalCents).toBeNull();
      expect(row.costs.totalUnavailableReason).toEqual(expect.any(String));
      expect(row.rejectionReasons.length).toBeGreaterThan(0);
    }
    const sales = analysis.candidates.filter(
      (row) => row.kind === "card_then_fund" && row.feasible,
    );
    expect(sales.length).toBeGreaterThanOrEqual(2);
    const recommended = sales.find((row) => row.id === analysis.recommendedCandidateId);
    const peak = sales.find((row) =>
      row.portfolioImpact.soldInstrumentKeys.includes("US_EQUITY:PEAK"),
    );
    expect(peak).toBeTruthy();
    expect(peak?.id).not.toBe(analysis.recommendedCandidateId);
    expect(peak?.costs.totalCents).toBeGreaterThan(recommended?.costs.totalCents ?? 0);
    const signatures = analysis.candidates.map((row) =>
      row.flows
        .filter((flow) => flow.phase === "later")
        .map((flow) => `${flow.fromNode}:${flow.toNode}:${flow.amountCents}:${flow.date}`)
        .join("|"),
    );
    expect(new Set(signatures).size).toBe(signatures.length);
  });
});

describe("Jeronimo debit and overrides", () => {
  it("is infeasible and does not say the purchase was funded", () => {
    const report = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      {},
      "debit",
    );
    expect(report.analysis.status).toBe("infeasible");
    expect(report.analysis.recommendedCandidateId).toBeNull();
    expect(report.analysis.timeline.withPlan).toEqual([]);
    expect(report.headline).not.toMatch(/\bfunded\b/i);
    expect(report.headline).not.toMatch(/\bsafe\b/i);
    expect(report.headline).not.toMatch(/\bapproved\b/i);
    expect(
      report.analysis.candidates.every((row) => row.costs.totalCents === null || row.feasible),
    ).toBe(true);
  });

  it("changes the book when protection, price, floor, paycheck, or the market changes", () => {
    const base = card().analysis;
    const recommended = base.candidates.find((row) => row.id === base.recommendedCandidateId);
    const baseCost = recommended?.costs.totalCents ?? null;
    const unprotected = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      { protectedSymbols: [] },
      "card",
      "jeronimo-card",
    ).analysis;
    const unprotectedPick = unprotected.candidates.find(
      (row) => row.id === unprotected.recommendedCandidateId,
    );
    expect(unprotectedPick?.portfolioImpact.soldInstrumentKeys).toContain("US_EQUITY:NVDA");
    expect(unprotectedPick?.rejectionReasons.some((row) => row.code === "blocked_by_policy")).toBe(
      false,
    );
    expect(unprotectedPick?.costs.totalCents).not.toBe(baseCost);
    expect(unprotected.policiesApplied.map((row) => row.instrumentKey)).not.toContain(
      "US_EQUITY:NVDA",
    );

    const larger = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      { purchaseCents: JERONIMO_PURCHASE_INCREASE_CENTS },
      "card",
      "jeronimo-card",
    ).analysis;
    expect(
      larger.candidates.find((row) => row.id === larger.recommendedCandidateId)?.costs.totalCents,
    ).not.toBe(baseCost);

    const floor = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      { checkingFloorCents: JERONIMO_RAISED_CHECKING_FLOOR_CENTS },
      "card",
      "jeronimo-card",
    ).analysis;
    expect(
      floor.candidates.find((row) => row.id === floor.recommendedCandidateId)?.costs.totalCents,
    ).not.toBe(baseCost);

    const delayed = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      { paycheckDate: addCalendarDays(isoDate("2026-11-13"), JERONIMO_PAYCHECK_DELAY_DAYS) },
      "card",
      "jeronimo-card",
    ).analysis;
    expect(JSON.stringify(delayed.candidates)).not.toBe(JSON.stringify(base.candidates));

    const stressed = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      { marketShockPct: -20 },
      "card",
      "jeronimo-card",
    ).analysis;
    expect(
      stressed.candidates.find((row) => row.id === stressed.recommendedCandidateId)?.costs
        .totalCents,
    ).not.toBe(baseCost);
  });

  it("maps the shell twist and echoes the caller's request id", () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    const body = runJeronimoShellAnalysis(
      {
        purchaseAmountCents: jeronimoPurchase.amountCents,
        paycheckDate: "2026-11-13",
        protectNvda: true,
        marketShock: 0,
        reserveFloorCents: jeronimoPersona.policy.checkingFloorCents,
        requestId,
      },
      "req_fallback",
    );
    expect(body.requestId).toBe(requestId);
    expect(body.headline).not.toMatch(/\b(funded|safe|approved)\b/i);
    expect(body.analysis.status).toBe("needs_approval");
    expect(body.analysis.policiesApplied.map((row) => row.instrumentKey)).toContain(
      "US_EQUITY:NVDA",
    );
    const shocked = runJeronimoShellAnalysis(
      { protectNvda: false, marketShock: 0.2, requestId },
      "req_fallback",
    );
    const pick = shocked.analysis.candidates.find(
      (row) => row.id === shocked.analysis.recommendedCandidateId,
    );
    expect(pick?.portfolioImpact.soldInstrumentKeys).toContain("US_EQUITY:NVDA");
    expect(pick?.costs.totalCents).not.toBe(
      body.analysis.candidates.find((row) => row.id === body.analysis.recommendedCandidateId)?.costs
        .totalCents,
    );
    expect(() => runJeronimoShellAnalysis({ purchaseCents: 100 }, "req_fallback")).toThrow();
  });

  it("answers the route with a request id and the same card status", () => {
    const body = runJeronimoAnalysis({}, "req_testanalyze1");
    expect(body.requestId).toBe("req_testanalyze1");
    expect(body.analysis.status).toBe("needs_approval");
    expect(body.analysis.purchaseAmountCents).toBe(jeronimoPurchase.amountCents);
    const again = buildFundingAnalysis({
      snapshot: snapshot(),
      policy: jeronimoPersona.policy,
      purchase: jeronimoPurchase,
      checkout: "card",
      cardAccountId: "jeronimo-card",
    });
    expect(JSON.stringify(again)).toBe(JSON.stringify(body.analysis));
    expect(() => runJeronimoAnalysis({ purchaseCents: -1 }, "req_testanalyze1")).toThrow();
  });

  it("stays under a tenth of a second after the first call", () => {
    card();
    const started = performance.now();
    card();
    expect(performance.now() - started).toBeLessThan(100);
  });
});
