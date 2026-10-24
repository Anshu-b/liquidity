import { describe, expect, it } from "vitest";
import {
  annualRate,
  cents,
  isoDate,
  type FinancialAccount,
  type Obligation,
} from "@/lib/contracts";
import { optimizeFunding } from "@/lib/finance";
import { CREATED_AT } from "./support";

/**
 * Deterministic generator. Tests must not call Math.random.
 *
 * @param seed - Starting state.
 * @returns A function that returns the next uint32.
 * Side effects: none beyond the closure.
 */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state;
  };
}

function observation() {
  return {
    origin: "scenario" as const,
    observedAt: CREATED_AT,
    verification: "confirmed" as const,
  };
}

describe("funding invariants", () => {
  it("keeps cents integral, funds the obligation, and repeats the plan id", () => {
    const next = lcg(0x4c515549);
    for (let index = 0; index < 24; index += 1) {
      const checkingBalance = 400_000 + (next() % 800_000);
      const savingsBalance = 200_000 + (next() % 600_000);
      const obligationAmount = 50_000 + (next() % 300_000);
      const accounts: FinancialAccount[] = [
        {
          id: "prop-checking",
          personaId: "prop",
          kind: "checking",
          name: "Checking",
          balanceCents: cents(checkingBalance),
          observation: observation(),
          includedInForecast: true,
          fundingEligible: true,
          executionEnabled: false,
        },
        {
          id: "prop-savings",
          personaId: "prop",
          kind: "savings",
          name: "Savings",
          balanceCents: cents(savingsBalance),
          apy: annualRate(0.02),
          observation: observation(),
          includedInForecast: true,
          fundingEligible: true,
          executionEnabled: false,
        },
      ];
      const obligations: Obligation[] = [
        {
          id: "prop-bill",
          type: "invoice",
          title: "Bill",
          amountCents: cents(obligationAmount),
          dueDate: isoDate("2026-11-16"),
          status: "upcoming",
          verified: true,
        },
      ];
      const input = {
        asOfDate: isoDate("2026-10-24"),
        horizonDays: 60 as const,
        accounts,
        obligations,
        inflows: [],
        policy: {
          checkingFloorCents: cents(50_000),
          savingsFloorCents: cents(20_000),
          requireApprovalForEveryTransfer: true,
          allowSales: false,
          allowBorrowing: false,
          protectRetirementAccounts: true,
          paymentBufferDays: 2,
          notifyThresholdCents: cents(0),
        },
        transactions: [],
        obligationIds: ["prop-bill"],
        createdAt: CREATED_AT,
      };
      const first = optimizeFunding(input);
      const second = optimizeFunding(input);
      expect(second.plan.id).toBe(first.plan.id);
      expect(second.plan.forecastHash).toBe(first.plan.forecastHash);
      for (const action of first.plan.actions) {
        expect(Number.isSafeInteger(action.amountCents)).toBe(true);
      }
      if (first.plan.status === "infeasible") {
        continue;
      }
      expect(first.forecast.every((day) => day.policyBreaches.length === 0)).toBe(true);
      const funded = first.plan.actions.reduce((total, action) => total + action.amountCents, 0);
      expect(funded).toBe(obligationAmount);
      for (const day of first.forecast) {
        expect(Number.isSafeInteger(day.checkingClosingCents)).toBe(true);
        expect(Number.isSafeInteger(day.savingsClosingCents)).toBe(true);
      }
    }
  });
});
