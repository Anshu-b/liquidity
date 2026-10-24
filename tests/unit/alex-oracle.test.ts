import { describe, expect, it } from "vitest";
import { fundingDecisionSchema, isoDate } from "@/lib/contracts";
import { alexOracle, alexPersona } from "@/lib/demo";
import { decide, delayInflow, sumKind } from "./support";

describe("Alex funding oracle", () => {
  const onTime = decide(alexPersona);
  const delayed = decide(
    delayInflow(
      alexPersona,
      "alex-payroll-oct",
      isoDate(alexOracle.delayedPayroll.shiftedExpectedOn),
    ),
  );

  it("parses both decisions against the funding contract", () => {
    expect(fundingDecisionSchema.parse(onTime).plan.personaId).toBe("alex");
    expect(fundingDecisionSchema.parse(delayed).plan.personaId).toBe("alex");
  });

  it("funds the on-time path with $1,519 of savings and a $625 top-up before October 29", () => {
    const savings = onTime.plan.actions.filter((action) => action.kind === "savings_transfer");
    expect(sumKind(onTime.plan.actions, "savings_transfer")).toBe(
      alexOracle.onTimePayroll.netSavingsContributionCents,
    );
    const early = savings.filter(
      (action) =>
        action.expectedSettlementOn < alexOracle.onTimePayroll.earlyTopUp.bufferedPaymentDate,
    );
    expect(early.reduce((total, action) => total + action.amountCents, 0)).toBe(
      alexOracle.onTimePayroll.earlyTopUp.amountCents,
    );
    expect(early[0]?.effectiveOn).toBe(alexOracle.onTimePayroll.earlyTopUp.suggestedInitiateOn);
    expect(onTime.plan.status).toBe("conditional");
    expect(onTime.plan.explanationFacts).toContain("net_savings_contribution_cents=151900");
    expect(onTime.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
  });

  it("funds the eight-day delay with $3,709 and holds the horizon floors", () => {
    expect(sumKind(delayed.plan.actions, "savings_transfer")).toBe(
      alexOracle.delayedPayroll.netSavingsContributionCents,
    );
    expect(delayed.plan.status).toBe("needs_approval");
    const last = delayed.forecast.at(-1);
    expect(last?.checkingClosingCents).toBe(alexOracle.delayedPayroll.horizonCheckingCents);
    expect(last?.savingsClosingCents).toBe(alexOracle.delayedPayroll.horizonSavingsCents);
    expect(delayed.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
  });

  it("reports a computed safe-to-spend figure and does not breach the chosen plan", () => {
    expect(onTime.plan.explanationFacts).toContain("safe_to_spend_cents=29100");
    expect(
      onTime.plan.actions.reduce((total, action) => total + action.amountCents, 0) + 219_000,
    ).toBe(alexOracle.obligationsTotalCents);
  });
});
