import { describe, expect, it } from "vitest";
import { jordanPersona } from "@/lib/demo";
import { estimatePropertyValue } from "@/lib/finance";
import { decide, sumKind } from "./support";

const DISCLOSURE = "Not an existing facility—requires application";

describe("Jordan Capital Studio", () => {
  const decision = decide(jordanPersona);
  const stressed = decide(jordanPersona, { stressMarketDrop: 0.25 });

  it("ranks cash, crypto, and a partial low-gain lot ahead of the securities-only sale", () => {
    expect(decision.plan.id).toContain("cash-crypto-and-lots");
    expect(decision.plan.status).toBe("needs_approval");
    expect(decision.plan.estimatedCostCents).toBe(17_000);
    expect(decision.plan.costBreakdown.capital_gains_tax).toBe(17_000);
    expect(sumKind(decision.plan.actions, "checking_cash")).toBe(200_000);
    expect(sumKind(decision.plan.actions, "savings_transfer")).toBe(300_000);
    expect(sumKind(decision.plan.actions, "sell_crypto")).toBe(1_800_000);
    expect(sumKind(decision.plan.actions, "sell_security")).toBe(1_700_000);
    expect(decision.plan.actions.some((action) => action.sourceId === "jordan-lot-b")).toBe(true);
    expect(decision.plan.actions.some((action) => action.sourceId === "jordan-lot-a")).toBe(false);
    expect(decision.plan.riskFlags).toContain("crypto_volatility");
    expect(decision.plan.explanationFacts).toContain("safe_to_spend_cents=0");
  });

  it("keeps the required comparison families with documented costs", () => {
    const sale = decision.candidates.find((plan) => plan.id.includes("cash-and-tax-lot-sale"));
    const line = decision.candidates.find(
      (plan) => plan.id.includes("-existing-line-") && !plan.id.includes("existing-line-and-cash"),
    );
    const lineAndCash = decision.candidates.find((plan) =>
      plan.id.includes("existing-line-and-cash"),
    );
    const hybrid = decision.candidates.find((plan) => plan.id.includes("hybrid-"));
    const high = decision.candidates.find((plan) => plan.id.includes("sale-highest-tax-lot"));
    expect(sale?.estimatedCostCents).toBe(35_000);
    expect(
      sale?.actions.some(
        (action) => action.sourceId === "jordan-lot-b" && action.amountCents === 3_500_000,
      ),
    ).toBe(true);
    expect(line?.estimatedCostCents).toBe(178_027);
    expect(line?.costBreakdown.loan_interest).toBe(178_027);
    expect(sumKind(line?.actions ?? [], "existing_credit_line")).toBe(3_800_000);
    expect(lineAndCash?.estimatedCostCents).toBe(163_973);
    expect(hybrid?.estimatedCostCents).toBe(99_486);
    expect(hybrid?.costBreakdown.loan_interest).toBe(81_986);
    expect(hybrid?.costBreakdown.capital_gains_tax).toBe(17_500);
    expect(high?.estimatedCostCents).toBe(187_500);
    expect(high?.actions.some((action) => action.sourceId === "jordan-lot-a")).toBe(true);
  });

  it("excludes the hypothetical HELOC and the house, and still clears the line under a 25% drop", () => {
    const heloc = decision.excludedInstruments.find(
      (row) => row.id === "jordan-heloc-hypothetical",
    );
    expect(heloc?.reason).toBe(DISCLOSURE);
    expect(decision.plan.actions.some((action) => action.kind.startsWith("hypothetical_"))).toBe(
      false,
    );
    const home = decision.excludedInstruments.find((row) => row.id === "jordan-home");
    expect(home?.reason).toContain("property-equity-not-spendable");
    const house = jordanPersona.properties[0];
    expect(house).toBeDefined();
    const value = estimatePropertyValue(house!);
    expect(value.estimatedValueCents).toBe(90_000_000);
    expect(value.equityCents).toBe(40_000_000);
    expect(value.method).toBe("scenario_assumption");
    expect(stressed.plan.status).toBe("needs_approval");
    expect(stressed.plan.riskFlags).toContain("market_drop_stress");
    const stressedLine = stressed.candidates.find(
      (plan) => plan.id.includes("-existing-line-") && !plan.id.includes("existing-line-and-cash"),
    );
    expect(stressedLine?.status).toBe("needs_approval");
    expect(stressedLine?.estimatedCostCents).toBe(178_027);
  });
});
