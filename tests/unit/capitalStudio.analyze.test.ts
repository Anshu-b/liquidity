/**
 * Jordan's studio view is the optimizer's output, not a second price list.
 */
import { describe, expect, it } from "vitest";
import { flowWidth, fundingPath } from "@/components/capital-studio/FundingDiagram";
import { cents, formatUsd } from "@/lib/contracts";
import { acceptStudioResponse } from "@/lib/demo/capitalStudio/accept";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { jordanPersona } from "@/lib/demo/personas";
import { saleMarkCents } from "./support";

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

  it("states the securities line as available credit and the balance drawn today", () => {
    const account = jordanPersona.accounts.find((row) => row.kind === "line_of_credit");
    const line = view.snapshot.find((row) => row.id === account?.id);
    const drawn = account?.outstandingBalanceCents;
    expect(account?.availableCreditCents).toBeDefined();
    expect(drawn).toBeDefined();
    expect(line?.label).toBe("Securities line");
    expect(line?.amountCents).toBe(account?.availableCreditCents);
    const formatted = formatUsd(cents(drawn ?? 0));
    const dollars = formatted.endsWith(".00") ? formatted.slice(0, -3) : formatted;
    expect(line?.note).toBe(drawn === undefined ? "Available" : `${dollars} drawn today`);
    expect(line?.note.toLowerCase()).not.toContain("not drawn");
    const recommended = view.strategies.find((strategy) => strategy.recommended);
    expect(
      recommended?.sources.some((source) => source.kind === "credit" && source.amountCents > 0),
    ).toBe(true);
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

  it("names the recommended card from the legs in the default and stressed runs", () => {
    const recommended = view.strategies.find((strategy) => strategy.recommended);
    expect(recommended?.specId).toBe("existing-line");
    expect(recommended?.costCents).toBe(187_397);
    expect(recommended?.sources).toHaveLength(1);
    expect(recommended?.title).toBe(recommended?.sources[0]?.label);
    expect(recommended?.title).toBe("Securities line");
    expect(recommended?.sources[0]?.context).toBe("Borrowed at 9.5% · room $60,000");
    const sale = view.strategies.find((strategy) => strategy.specId === "cash-and-tax-lot-sale");
    expect(
      sale?.sources.some((source) => source.kind === "checking" || source.kind === "savings"),
    ).toBe(false);
    expect(sale?.title).toBe("Tech stock, lot B (stock)");
    expect(sale?.title).toBe(sale?.sources[0]?.label);
    const hybrid = view.strategies.find((strategy) => strategy.specId === "hybrid-cash-sale-line");
    const hybridLabels = hybrid?.sources.map((source) => source.label) ?? [];
    expect(hybridLabels).toHaveLength(2);
    expect(new Set(hybridLabels)).toEqual(
      new Set(["Tech stock, lot B (stock)", "Securities line"]),
    );
    expect(hybrid?.title).toBe(`${hybridLabels[0]} and ${hybridLabels[1]}`);
    expect(hybrid?.title).not.toMatch(/\bCash\b/);

    const stressed = studio({ marketShockPct: -25 });
    const winner = stressed.strategies.find((strategy) => strategy.recommended);
    expect(winner?.specId).toBe("cash-and-tax-lot-sale");
    expect(winner?.costCents).toBe(0);
    expect(winner?.sources).toHaveLength(1);
    expect(winner?.sources[0]?.kind).toBe("security");
    expect(winner?.title).toBe(winner?.sources[0]?.label);
    expect(winner?.title).toBe("Tech stock, lot B (stock)");
    expect(winner?.title).not.toMatch(/\bCash\b/);
    expect(stressed.stress.capacityBeforeCents).toBe(6_000_000);
    expect(stressed.stress.capacityAfterCents).toBe(5_437_500);

    const labels = view.holdings.map((holding) => holding.label);
    expect(labels).toEqual([
      "Index fund, lot A (stock)",
      "Tech stock, lot B (stock)",
      "Bitcoin (crypto)",
      "Ether (crypto)",
    ]);
    expect(labels.join(" ")).not.toMatch(/SCN-/);
    expect(view.snapshot.find((row) => row.id === "property-equity")?.note).toBe("not used");
  });

  it("shows the engine's stressed marks on the stocks and crypto chips", () => {
    const calmStocks = saleMarkCents(jordanPersona, "sell_security", false);
    const calmCrypto = saleMarkCents(jordanPersona, "sell_crypto", false);
    const stressedStocks = saleMarkCents(jordanPersona, "sell_security", true);
    const stressedCrypto = saleMarkCents(jordanPersona, "sell_crypto", true);
    const brokerage = jordanPersona.accounts.find((account) => account.kind === "brokerage");
    const cryptoAccount = jordanPersona.accounts.find((account) => account.kind === "crypto");
    const calmStockRow = view.snapshot.find((row) => row.id === brokerage?.id);
    const calmCryptoRow = view.snapshot.find((row) => row.id === cryptoAccount?.id);
    expect(calmStockRow?.label).toBe("Stocks");
    expect(calmCryptoRow?.label).toBe("Crypto");
    expect(calmStockRow?.amountCents).toBe(calmStocks);
    expect(calmCryptoRow?.amountCents).toBe(calmCrypto);
    expect(calmStockRow?.amountCents).toBe(brokerage?.marketValueCents);
    expect(calmCryptoRow?.amountCents).toBe(cryptoAccount?.marketValueCents);
    expect(calmStockRow?.note).toBe("two purchases");
    expect(calmCryptoRow?.note).toBe("sample prices");

    const stressed = studio({ marketShockPct: -25 });
    const stockRow = stressed.snapshot.find((row) => row.id === brokerage?.id);
    const cryptoRow = stressed.snapshot.find((row) => row.id === cryptoAccount?.id);
    expect(stressedStocks).toBeLessThan(calmStocks);
    expect(stressedCrypto).toBeLessThan(calmCrypto);
    expect(stockRow?.amountCents).toBe(stressedStocks);
    expect(cryptoRow?.amountCents).toBe(stressedCrypto);
    expect(stockRow?.note).toBe("after 25% drop");
    expect(cryptoRow?.note).toBe("after 25% drop");
    expect(stockRow?.amountCents).toBe(stressed.stress.securitiesAfterCents);

    const lineAccount = jordanPersona.accounts.find((account) => account.kind === "line_of_credit");
    const calmLine = view.snapshot.find((row) => row.id === lineAccount?.id);
    const stressedLine = stressed.snapshot.find((row) => row.id === lineAccount?.id);
    expect(calmLine?.amountCents).toBe(lineAccount?.availableCreditCents);
    expect(stressedLine?.amountCents).toBe(stressed.stress.capacityAfterCents);
    expect(stressedLine?.amountCents).toBeLessThan(calmLine?.amountCents ?? 0);
    expect(stressedLine?.note).toBe(calmLine?.note);

    const locked = studio({ marketShockPct: -25, protectedSymbols: ["SCN-B"] });
    expect(locked.snapshot.find((row) => row.id === brokerage?.id)?.amountCents).toBe(
      stressedStocks,
    );
    expect(locked.snapshot.find((row) => row.id === cryptoAccount?.id)?.amountCents).toBe(
      stressedCrypto,
    );

    expect(locked.snapshot.find((row) => row.id === lineAccount?.id)?.amountCents).toBe(
      stressed.stress.capacityAfterCents,
    );

    for (const id of ["jordan-checking", "jordan-savings", "property-equity"]) {
      expect(stressed.snapshot.find((row) => row.id === id)?.amountCents).toBe(
        view.snapshot.find((row) => row.id === id)?.amountCents,
      );
      expect(stressed.snapshot.find((row) => row.id === id)?.note).toBe(
        view.snapshot.find((row) => row.id === id)?.note,
      );
    }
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
