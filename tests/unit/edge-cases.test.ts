import { describe, expect, it } from "vitest";
import { edgeCaseCatalog } from "@/lib/demo";
import { projectDailyBalances } from "@/lib/finance";
import { decide, loadTestingPersona, toOptimizeInput } from "./support";

const DISCLOSURE = "Not an existing facility—requires application";

describe("T01–T12", () => {
  it("keeps the catalog ids stable", () => {
    expect(edgeCaseCatalog.personas.map((persona) => persona.id)).toEqual([
      "T01",
      "T02",
      "T03",
      "T04",
      "T05",
      "T06",
      "T07",
      "T08",
      "T09",
      "T10",
      "T11",
      "T12",
    ]);
  });

  it("T01 does not move savings when checking already clears the bill", () => {
    const decision = decide(loadTestingPersona("t01"));
    expect(decision.plan.status).toBe("needs_approval");
    expect(decision.plan.actions.some((action) => action.kind === "savings_transfer")).toBe(false);
    expect(decision.plan.estimatedCostCents).toBe(0);
    expect(decision.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
  });

  it("T02 stays conditional and keeps the gig payment out of the protected lane", () => {
    const decision = decide(loadTestingPersona("t02"));
    expect(decision.plan.status).toBe("conditional");
    const payDay = decision.forecast.find((day) => day.date === "2026-11-04");
    expect(payDay?.conditionalClosingCents).toBe(100_000);
    expect(payDay?.protectedClosingCents).toBe(-100_000);
    expect(decision.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
    expect(decision.plan.explanationFacts.join(" ")).not.toContain("safe_to_spend_status");
  });

  it("T03 pays the revolving card before the buffer and accrues less interest", () => {
    const decision = decide(loadTestingPersona("t03"));
    expect(decision.plan.id).toContain("early-card-pay");
    expect(
      decision.plan.assumptionIds.some((id) => id === "early-pay-t03-card-statement-2026-10-26"),
    ).toBe(true);
    const waiting = decision.candidates.find(
      (plan) => plan.id.includes("-checking-then-savings-") && !plan.id.includes("protected"),
    );
    expect(decision.plan.costBreakdown.card_interest).toBeLessThan(
      waiting?.costBreakdown.card_interest ?? 0,
    );
    expect(decision.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
  });

  it("T04 does not treat a transfer that settles after the due date as funding", () => {
    const decision = decide(loadTestingPersona("t04"));
    expect(decision.plan.status).toBe("infeasible");
    expect(decision.plan.estimatedCostCents).toBeNull();
    expect(
      decision.plan.actions.some(
        (action) =>
          action.kind === "savings_transfer" && action.expectedSettlementOn <= "2026-10-26",
      ),
    ).toBe(false);
    expect(decision.plan.explanationFacts.some((fact) => fact.startsWith("uncovered_cents="))).toBe(
      true,
    );
  });

  it("T05 is infeasible and does not promote the hypothetical HELOC", () => {
    const decision = decide(loadTestingPersona("t05"));
    expect(decision.plan.status).toBe("infeasible");
    expect(decision.plan.actions.some((action) => action.kind.startsWith("hypothetical_"))).toBe(
      false,
    );
    expect(
      decision.excludedInstruments.find((row) => row.id === "t05-heloc-hypothetical")?.reason,
    ).toBe(DISCLOSURE);
    expect(decision.plan.explanationFacts.some((fact) => fact.startsWith("uncovered_cents="))).toBe(
      true,
    );
  });

  it("T06 sells the lower-gain lot and does not report basis as tax", () => {
    const decision = decide(loadTestingPersona("t06"));
    expect(decision.plan.status).toBe("needs_approval");
    expect(decision.plan.actions.some((action) => action.sourceId === "t06-lot-low")).toBe(true);
    expect(decision.plan.actions.some((action) => action.sourceId === "t06-lot-high")).toBe(false);
    const tax = decision.plan.costBreakdown.capital_gains_tax ?? 0;
    expect(tax).toBeGreaterThan(0);
    expect(tax).toBeLessThan(1_900_000);
  });

  it("T07 prefers the loss lot and does not promise a cash refund", () => {
    const decision = decide(loadTestingPersona("t07"));
    expect(decision.plan.actions.some((action) => action.sourceId === "t07-lot-loss")).toBe(true);
    expect(decision.plan.actions.some((action) => action.sourceId === "t07-lot-gain")).toBe(false);
    expect(decision.plan.costBreakdown.capital_gains_tax ?? 0).toBe(0);
    expect(decision.plan.riskFlags).toContain("loss_is_not_a_cash_refund");
    expect(decision.plan.explanationFacts.join(" ")).toContain("does not create a cash refund");
  });

  it("T08 flags the crypto drop and does not draw a crypto-only line", () => {
    const decision = decide(loadTestingPersona("t08"), { stressMarketDrop: 0.3 });
    expect(decision.plan.riskFlags).toContain("crypto_volatility");
    expect(decision.plan.riskFlags).toContain("market_drop_stress");
    expect(decision.plan.actions.some((action) => action.kind === "sell_crypto")).toBe(true);
    for (const plan of decision.candidates) {
      expect(plan.actions.some((action) => action.sourceId === "t08-line")).toBe(false);
    }
  });

  it("T09 excludes property equity and the hypothetical HELOC", () => {
    const decision = decide(loadTestingPersona("t09"));
    expect(decision.plan.status).toBe("infeasible");
    expect(decision.excludedInstruments.find((row) => row.id === "t09-home")?.reason).toContain(
      "property-equity-not-spendable",
    );
    expect(
      decision.excludedInstruments.find((row) => row.id === "t09-heloc-hypothetical")?.reason,
    ).toBe(DISCLOSURE);
    expect(decision.plan.actions.some((action) => action.kind.startsWith("hypothetical_"))).toBe(
      false,
    );
  });

  it("T10 shares collateral, skips the duplicate card payment, and does not clear unverified income", () => {
    const persona = loadTestingPersona("t10");
    const decision = decide(persona);
    expect(decision.plan.status).toBe("conditional");
    const sharedCap = 3_750_000;
    for (const plan of decision.candidates) {
      const drawn = plan.actions
        .filter((action) => action.kind === "existing_credit_line")
        .reduce((total, action) => total + action.amountCents, 0);
      expect(drawn).toBeLessThanOrEqual(sharedCap);
    }
    const forecast = projectDailyBalances(toOptimizeInput(persona));
    expect(
      forecast.some((day) => day.events.some((event) => event.includes("Scheduled card payment"))),
    ).toBe(false);
    const cardDay = forecast.find((day) =>
      day.events.some((event) => event.includes("Card statement")),
    );
    const previous = forecast[forecast.findIndex((day) => day === cardDay) - 1];
    expect(cardDay && previous).toBeTruthy();
    expect((previous?.checkingClosingCents ?? 0) - (cardDay?.checkingClosingCents ?? 0)).toBe(
      50_000,
    );
  });

  it("T11 refuses to invent safe-to-spend when checking is unavailable", () => {
    const decision = decide(loadTestingPersona("t11"));
    expect(decision.plan.status).toBe("infeasible");
    expect(decision.plan.estimatedCostCents).toBeNull();
    expect(decision.forecast).toEqual([]);
    expect(decision.plan.explanationFacts).toContain(
      "safe_to_spend_status=insufficient_verified_data",
    );
    expect(
      decision.plan.explanationFacts.some((fact) => fact.startsWith("safe_to_spend_cents=")),
    ).toBe(false);
  });

  it("T12 repeats the same plan id and forecast hash", () => {
    const persona = loadTestingPersona("t12");
    const first = decide(persona);
    const second = decide(persona);
    expect(second.plan.id).toBe(first.plan.id);
    expect(second.plan.forecastHash).toBe(first.plan.forecastHash);
    expect(second.forecast).toEqual(first.forecast);
  });
});
