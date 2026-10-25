import { describe, expect, it } from "vitest";
import { annualRate } from "@/lib/contracts";
import { buildScenarioChanges, initialLabDraft } from "@/components/demo/scenario-lab/changes";

describe("scenario lab changes", () => {
  it("omits resting Alex controls", () => {
    const draft = initialLabDraft("alex");
    expect(draft.horizon).toBe(30);
    expect(buildScenarioChanges(draft, "alex")).toEqual([]);
  });

  it("sends a payroll delay and a moved checking floor for Alex", () => {
    const draft = {
      ...initialLabDraft("alex"),
      payrollDays: 8,
      checkingFloorCents: 200_000,
      expenseCents: 25_000,
      expenseDate: "2026-11-02",
      stress: 0.2 as const,
      apr: 0.095,
    };
    expect(buildScenarioChanges(draft, "alex")).toEqual([
      { type: "payroll_delay", days: 8 },
      { type: "checking_floor", checkingFloorCents: 200_000 },
      {
        type: "expense",
        amountCents: 25_000,
        dueOn: "2026-11-02",
        title: "Proposed expense",
      },
    ]);
  });

  it("sends stress and an opted-in APR for Jordan and skips an empty expense", () => {
    const draft = {
      ...initialLabDraft("jordan"),
      payrollDays: 8,
      expenseCents: 0,
      expenseDate: "2026-11-02",
      stress: 0.3 as const,
      apr: 0.095,
    };
    expect(buildScenarioChanges(draft, "jordan")).toEqual([
      { type: "market_stress", dropRatio: 0.3 },
      { type: "borrowing_apr", annualRate: annualRate(0.095) },
    ]);
  });

  it("drops a rate outside 0 to 1 instead of throwing", () => {
    const draft = { ...initialLabDraft("jordan"), apr: 9.5 };
    expect(buildScenarioChanges(draft, "jordan")).toEqual([]);
  });
});
