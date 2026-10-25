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

  it("features the securities line and two funded alternatives", () => {
    expect(view.goalCents).toBe(4_000_000);
    expect(view.personaName).toBe("Ishayu");
    expect(view.question).toContain("tuition");
    expect(view.featuredSpecIds).toEqual([
      "existing-line",
      "hybrid-cash-sale-line",
      "cash-and-tax-lot-sale",
    ]);
    const featured = view.strategies.filter((strategy) =>
      view.featuredSpecIds.includes(strategy.specId),
    );
    expect(featured.map((strategy) => strategy.costCents)).toEqual([187_397, 199_299, 211_200]);
    expect(featured.every((strategy) => strategy.funded)).toBe(true);
    const recommended = featured[0];
    expect(recommended?.recommended).toBe(true);
    expect(recommended?.sources.map((source) => source.amountCents)).toEqual([4_000_000]);
    expect(recommended?.sources[0]?.kind).toBe("credit");
    expect(formatUsd(cents(187_397))).toBe("$1,873.97");
    expect(formatUsd(cents(211_200))).toBe("$2,112.00");
  });

  it("leaves cash-only unfunded and keeps the home-equity line out", () => {
    const cash = view.strategies.find((strategy) => strategy.specId === "checking-then-savings");
    expect(cash?.funded).toBe(false);
    expect(cash?.costCents).toBeNull();
    expect(cash?.shortfallCents).toBeGreaterThan(0);
    expect(view.featuredSpecIds).not.toContain("checking-then-savings");
    expect(view.helocDisclosure).toBe("Not an existing facility—requires application");
    expect(view.safeToSpendCents).toBe(0);
  });

  it("does not change the recommendation when the locked holding was not in it", () => {
    const locked = studio({ protectedSymbols: ["SCN-B"] });
    expect(locked.protection.recommendedChanged).toBe(false);
    expect(locked.protection.message).toMatch(/not in the recommended mix/i);
    expect(locked.strategies.find((strategy) => strategy.recommended)?.costCents).toBe(187_397);
    expect(
      locked.strategies
        .find((strategy) => strategy.recommended)
        ?.sources.some((source) => source.symbol === "SCN-B"),
    ).toBe(false);
    const sale = locked.strategies.find((strategy) => strategy.specId === "cash-and-tax-lot-sale");
    expect(sale?.costCents).toBe(484_000);
    expect(sale?.sources.some((source) => source.symbol === "SCN-A")).toBe(true);
  });

  it("reruns the optimizer when the locked holding was in the stressed recommendation", () => {
    const locked = studio({ marketShockPct: -25, protectedSymbols: ["SCN-B"] });
    const winner = locked.strategies.find((strategy) => strategy.recommended);
    expect(locked.protection.recommendedChanged).toBe(true);
    expect(winner?.costCents).toBe(187_397);
    expect(winner?.specId).toBe("existing-line");
    expect(winner?.sources.some((source) => source.symbol === "SCN-B")).toBe(false);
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
    const line = stressed.strategies.find((strategy) => strategy.specId === "existing-line");
    expect(line?.funded).toBe(true);
    expect(line?.costCents).toBe(187_397);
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
