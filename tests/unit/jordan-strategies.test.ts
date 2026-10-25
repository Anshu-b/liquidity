import { describe, expect, it } from "vitest";
import { jordanPersona } from "@/lib/demo";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { estimatePropertyValue } from "@/lib/finance";
import { decide, sumKind } from "./support";

const DISCLOSURE = "Not an existing facility—requires application";

describe("Ishayu tuition funding", () => {
  const decision = decide(jordanPersona);
  const stressed = decide(jordanPersona, { stressMarketDrop: 0.25 });

  it("ranks the securities line ahead of selling the short-term lots", () => {
    expect(decision.plan.id).toContain("existing-line");
    expect(decision.plan.id).not.toContain("existing-line-and-cash");
    expect(decision.plan.id).not.toContain("hybrid");
    expect(decision.plan.status).toBe("needs_approval");
    expect(decision.plan.estimatedCostCents).toBe(187_397);
    expect(decision.plan.costBreakdown.loan_interest).toBe(187_397);
    expect(decision.plan.costBreakdown.capital_gains_tax).toBeUndefined();
    expect(sumKind(decision.plan.actions, "existing_credit_line")).toBe(4_000_000);
    expect(sumKind(decision.plan.actions, "sell_security")).toBe(0);
    expect(sumKind(decision.plan.actions, "checking_cash")).toBe(0);
    expect(sumKind(decision.plan.actions, "savings_transfer")).toBe(0);
    expect(decision.plan.riskFlags).toContain("variable_rate");
    expect(decision.plan.riskFlags).toContain("collateral_call_risk");
    expect(decision.plan.explanationFacts).toContain("safe_to_spend_cents=0");
  });

  it("keeps the sale and the blend more expensive for explainable tax reasons", () => {
    const sale = decision.candidates.find((plan) => plan.id.includes("cash-and-tax-lot-sale"));
    const hybrid = decision.candidates.find((plan) => plan.id.includes("hybrid-"));
    const high = decision.candidates.find((plan) => plan.id.includes("sale-highest-tax-lot"));
    expect(sale?.estimatedCostCents).toBe(211_200);
    expect(sale?.costBreakdown.capital_gains_tax).toBe(211_200);
    expect(
      sale?.actions.some(
        (action) => action.sourceId === "jordan-lot-b" && action.amountCents === 4_000_000,
      ),
    ).toBe(true);
    expect(hybrid?.estimatedCostCents).toBe(199_299);
    expect(hybrid?.costBreakdown.loan_interest).toBe(93_699);
    expect(hybrid?.costBreakdown.capital_gains_tax).toBe(105_600);
    expect(sumKind(hybrid?.actions ?? [], "existing_credit_line")).toBe(2_000_000);
    expect(sumKind(hybrid?.actions ?? [], "sell_security")).toBe(2_000_000);
    expect(high?.estimatedCostCents).toBe(484_000);
    expect(high?.actions.some((action) => action.sourceId === "jordan-lot-a")).toBe(true);
    expect(sale?.actions.some((action) => action.sourceId === "jordan-lot-a")).toBe(false);
  });

  it("excludes the hypothetical HELOC and reranks to a zero-tax sale under a 25% drop", () => {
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

    expect(stressed.plan.id).toContain("cash-and-tax-lot-sale");
    expect(stressed.plan.status).toBe("needs_approval");
    expect(stressed.plan.estimatedCostCents).toBe(0);
    expect(stressed.plan.costBreakdown.capital_gains_tax).toBe(0);
    expect(stressed.plan.riskFlags).toContain("market_drop_stress");
    expect(sumKind(stressed.plan.actions, "sell_security")).toBe(4_000_000);
    const stressedLine = stressed.candidates.find(
      (plan) => plan.id.includes("-existing-line-") && !plan.id.includes("hybrid"),
    );
    expect(stressedLine?.status).toBe("needs_approval");
    expect(stressedLine?.estimatedCostCents).toBe(187_397);
    expect(stressedLine?.riskFlags).toContain("market_drop_stress");
  });

  it("returns to the line when the stressed sale lot is locked", () => {
    const locked = analyzeCapitalStudio({ marketShockPct: -25, protectedSymbols: ["SCN-B"] });
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;
    expect(locked.studio.protection.recommendedChanged).toBe(true);
    expect(locked.studio.protection.message).toContain("$1,873.97");
    const winner = locked.studio.strategies.find((strategy) => strategy.recommended);
    expect(winner?.specId).toBe("existing-line");
    expect(winner?.costCents).toBe(187_397);
    expect(winner?.sources.some((source) => source.symbol === "SCN-B")).toBe(false);
    const untouched = analyzeCapitalStudio({ protectedSymbols: ["SCN-B"] });
    expect(untouched.ok).toBe(true);
    if (!untouched.ok) return;
    expect(untouched.studio.protection.recommendedChanged).toBe(false);
    expect(untouched.studio.protection.message).toMatch(/not in the recommended mix/i);
    const sale = untouched.studio.strategies.find(
      (strategy) => strategy.specId === "cash-and-tax-lot-sale",
    );
    expect(sale?.costCents).toBe(484_000);
    expect(sale?.sources.some((source) => source.symbol === "SCN-A")).toBe(true);
  });
});
