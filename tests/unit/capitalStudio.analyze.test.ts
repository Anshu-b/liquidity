/**
 * Jordan's studio view is the optimizer's output, not a second price list.
 */
import { describe, expect, it } from "vitest";
import { flowWidth, fundingPath } from "@/components/capital-studio/FundingDiagram";
import { cents, formatUsd } from "@/lib/contracts";
import { acceptStudioResponse } from "@/lib/demo/capitalStudio/accept";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";

function studio(request: Parameters<typeof analyzeCapitalStudio>[0] = {}) {
  const result = analyzeCapitalStudio(request);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.studio;
}

describe("Capital Studio adapter", () => {
  const view = studio();

  it("features the $170 recommendation and two funded alternatives", () => {
    expect(view.goalCents).toBe(4_000_000);
    expect(view.featuredSpecIds).toEqual([
      "cash-crypto-and-lots",
      "cash-and-tax-lot-sale",
      "hybrid-cash-sale-line",
    ]);
    const featured = view.strategies.filter((strategy) =>
      view.featuredSpecIds.includes(strategy.specId),
    );
    expect(featured.map((strategy) => strategy.costCents)).toEqual([17_000, 35_000, 99_486]);
    expect(featured.every((strategy) => strategy.funded)).toBe(true);
    const recommended = featured[0];
    expect(recommended?.recommended).toBe(true);
    expect(recommended?.sources.map((source) => source.amountCents)).toEqual([
      200_000, 300_000, 1_200_000, 600_000, 1_700_000,
    ]);
    expect(formatUsd(cents(17_000))).toBe("$170.00");
    expect(formatUsd(cents(99_486))).toBe("$994.86");
  });

  it("keeps the line and the cash-only mix out of the funded picture", () => {
    const line = view.strategies.find((strategy) => strategy.specId === "existing-line-and-cash");
    expect(line?.costCents).toBe(163_973);
    expect(line?.funded).toBe(true);
    expect(view.featuredSpecIds).not.toContain("existing-line-and-cash");
    const cash = view.strategies.find((strategy) => strategy.specId === "checking-then-savings");
    expect(cash?.funded).toBe(false);
    expect(cash?.costCents).toBeNull();
    expect(cash?.shortfallCents).toBeGreaterThan(0);
    expect(view.helocDisclosure).toBe("Not an existing facility—requires application");
    expect(view.safeToSpendCents).toBe(0);
  });

  it("does not change the recommendation when the locked holding was not in it", () => {
    const locked = studio({ protectedSymbols: ["SCN-A"] });
    expect(locked.protection.recommendedChanged).toBe(false);
    expect(locked.protection.message).toMatch(/not in the recommended mix/i);
    expect(locked.strategies.find((strategy) => strategy.recommended)?.costCents).toBe(17_000);
    expect(
      locked.strategies
        .find((strategy) => strategy.recommended)
        ?.sources.some((source) => source.symbol === "SCN-B"),
    ).toBe(true);
  });

  it("reruns the optimizer when the locked holding was in the recommendation", () => {
    const locked = studio({ protectedSymbols: ["SCN-B"] });
    const winner = locked.strategies.find((strategy) => strategy.recommended);
    expect(locked.protection.recommendedChanged).toBe(true);
    expect(winner?.costCents).toBe(91_071);
    expect(winner?.sources.some((source) => source.symbol === "SCN-B")).toBe(false);
    expect(winner?.sources.some((source) => source.symbol === "SCN-A")).toBe(true);
    expect(winner?.funded).toBe(true);
  });

  it("reranks under a 25% drop and still funds the unchanged line", () => {
    const stressed = studio({ marketShockPct: -25 });
    expect(stressed.stress.outcome).toBe("reranked");
    expect(stressed.stress.capacityBeforeCents).toBe(6_000_000);
    expect(stressed.stress.capacityAfterCents).toBe(5_437_500);
    expect(stressed.stress.securitiesAfterCents).toBe(10_875_000);
    const winner = stressed.strategies.find((strategy) => strategy.recommended);
    expect(winner?.specId).toBe("cash-and-tax-lot-sale");
    expect(winner?.costCents).toBe(0);
    expect(winner?.funded).toBe(true);
    const line = stressed.strategies.find(
      (strategy) => strategy.specId === "existing-line-and-cash",
    );
    expect(line?.funded).toBe(true);
    expect(line?.costCents).toBe(163_973);
    expect(line?.unchangedUnderStress).toBe(true);
    expect(line?.riskierUnderStress).toBe(true);
    const cash = stressed.strategies.find(
      (strategy) => strategy.specId === "checking-then-savings",
    );
    expect(cash?.funded).toBe(false);
  });

  it("rejects a symbol that is not in the scenario", () => {
    const result = analyzeCapitalStudio({ protectedSymbols: ["NOPE"] });
    expect(result.ok).toBe(false);
  });

  it("builds one continuous path whose width follows the slice", () => {
    expect(flowWidth(2_000_000, 4_000_000)).toBe(5);
    expect(flowWidth(0, 4_000_000)).toBe(2);
    expect(flowWidth(4_000_000, 0)).toBe(2);
    const path = fundingPath(10, 20, 110, 80);
    expect(path.startsWith("M 10 20")).toBe(true);
    expect(path.endsWith("110 80")).toBe(true);
    expect(path).not.toContain("M 2");
  });

  it("drops a response that is not the latest request", () => {
    expect(acceptStudioResponse("a", "a", "a")).toBe(true);
    expect(acceptStudioResponse("a", "b", "a")).toBe(false);
    expect(acceptStudioResponse("a", "a", "b")).toBe(false);
  });
});
