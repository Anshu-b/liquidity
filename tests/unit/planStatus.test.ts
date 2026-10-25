import { describe, expect, it } from "vitest";
import { cents, isoDate } from "@/lib/contracts";
import { alexOracle, alexPersona } from "@/lib/demo";
import { derivePlanStatus } from "@/lib/finance";
import { decide, delayInflow, sumKind } from "./support";

const BANNED = /\b(funded|safe|approved)\b/i;

describe("derivePlanStatus", () => {
  it("does not call the current books a funded plan", () => {
    const status = derivePlanStatus();
    expect(status.lifecycle).toBe("current");
    expect(status.engineFeasible).toBe(false);
    expect(status.headline).not.toMatch(BANNED);
  });

  it("keeps an infeasible proposal infeasible in the headline", () => {
    const status = derivePlanStatus({
      context: "proposal",
      planStatus: "infeasible",
      protectedFeasible: false,
      reasons: ["Conditional lane is short 40000 cents against a reserve floor."],
      lowestCheckingCents: 60_000,
      checkingFloorCents: 100_000,
    });
    expect(status.lifecycle).toBe("proposed_infeasible");
    expect(status.headline.startsWith("No feasible funding strategy found")).toBe(true);
    expect(status.headline).toContain("$600.00");
    expect(status.headline).toContain("$1,000.00");
    expect(status.headline).not.toMatch(BANNED);
  });

  it("says a protected plan is waiting, not that it already funded the bills", () => {
    const status = derivePlanStatus({
      context: "proposal",
      planStatus: "needs_approval",
      protectedFeasible: true,
    });
    expect(status.lifecycle).toBe("awaiting_approval");
    expect(status.headline).not.toMatch(BANNED);
    expect(status.headline).toContain("waiting");
  });

  it("allows approved and funded only in those lifecycles", () => {
    const approved = derivePlanStatus({
      context: "proposal",
      planStatus: "needs_approval",
      protectedFeasible: true,
      workState: "APPROVED",
    });
    expect(approved.lifecycle).toBe("approved");
    expect(approved.headline).toMatch(/\bapproved\b/i);
    expect(approved.headline).not.toMatch(/\bfunded\b/i);

    const executed = derivePlanStatus({
      context: "proposal",
      planStatus: "executed",
      protectedFeasible: true,
      executed: true,
    });
    expect(executed.lifecycle).toBe("executed");
    expect(executed.headline).toMatch(/\bfunded\b/i);
  });

  it("does not promote an infeasible plan because a work item is open", () => {
    const status = derivePlanStatus({
      context: "proposal",
      planStatus: "infeasible",
      workState: "PROPOSED",
    });
    expect(status.lifecycle).toBe("proposed_infeasible");
    expect(status.headline).not.toMatch(BANNED);
  });
});

describe("Alex emergency expense", () => {
  const emergency = {
    id: "scenario-emergency-expense",
    type: "invoice" as const,
    title: "Unexpected expense",
    amountCents: cents(120_000),
    dueDate: isoDate("2026-10-24"),
    status: "upcoming" as const,
    verified: true,
  };
  const decision = decide({
    ...alexPersona,
    obligations: [...alexPersona.obligations, emergency],
  });

  it("stays infeasible when the bill posts before savings can settle", () => {
    expect(decision.plan.status).toBe("infeasible");
    expect(decision.plan.estimatedCostCents).toBeNull();
    expect(decision.plan.explanationFacts[0]).toMatch(/^No feasible funding strategy found/);
    expect(decision.plan.explanationFacts[0]).not.toMatch(BANNED);
    const saturday = decision.forecast.find((day) => day.date === "2026-10-24");
    expect(saturday?.checkingClosingCents).toBe(60_000);
    expect(saturday?.policyBreaches.some((row) => row.startsWith("checking_floor:"))).toBe(true);
    for (const date of ["2026-10-25", "2026-10-26"]) {
      const day = decision.forecast.find((row) => row.date === date);
      expect(day?.checkingClosingCents).toBe(60_000);
      expect(day?.policyBreaches.some((row) => row.startsWith("checking_floor:"))).toBe(true);
    }
    const repaired = decision.forecast.find((day) => day.date === "2026-10-27");
    expect(repaired?.checkingClosingCents).toBeGreaterThanOrEqual(alexOracle.checkingFloorCents);
  });

  it("drops a second candidate with the same movements", () => {
    const signatures = decision.candidates.map((plan) =>
      plan.actions
        .map(
          (action) =>
            `${action.kind}:${action.sourceId}:${action.amountCents}:${action.expectedSettlementOn}`,
        )
        .join("|"),
    );
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(signatures.length).toBeGreaterThan(0);
    // Distinct movements only. The pre-fix emergency path repeated one signature.
  });

  it("still funds the on-time and delayed oracles", () => {
    const onTime = decide(alexPersona);
    const delayed = decide(
      delayInflow(
        alexPersona,
        "alex-payroll-oct",
        isoDate(alexOracle.delayedPayroll.shiftedExpectedOn),
      ),
    );
    expect(sumKind(onTime.plan.actions, "savings_transfer")).toBe(
      alexOracle.onTimePayroll.netSavingsContributionCents,
    );
    expect(onTime.plan.status).toBe("conditional");
    expect(onTime.plan.explanationFacts[0]).not.toMatch(BANNED);
    expect(sumKind(delayed.plan.actions, "savings_transfer")).toBe(
      alexOracle.delayedPayroll.netSavingsContributionCents,
    );
    expect(delayed.plan.status).toBe("needs_approval");
    expect(delayed.plan.explanationFacts[0]).not.toMatch(BANNED);
    expect(delayed.forecast.at(-1)?.checkingClosingCents).toBe(
      alexOracle.delayedPayroll.horizonCheckingCents,
    );
  });
});
