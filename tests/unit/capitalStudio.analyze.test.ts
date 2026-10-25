/**
 * Jordan's studio view is the optimizer's output, not a second price list.
 */
import { describe, expect, it } from "vitest";
import { composeDiagram } from "@/components/capital-studio/diagramModel";
import { flowWidth, fundingPath } from "@/components/capital-studio/FundingDiagram";
import {
  annualRate,
  assetPolicySchema,
  canonicalInstrumentKey,
  cents,
  formatUsd,
} from "@/lib/contracts";
import { parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import {
  applyRatio,
  applyRatioFloor,
  enumerateFundingSources,
  optimizeFunding,
  quoteExistingDraw,
  simpleInterestCents,
} from "@/lib/finance";
import { acceptStudioResponse } from "@/lib/demo/capitalStudio/accept";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { linesFromStudio } from "@/lib/planChat/dossier";
import { jordanPersona } from "@/lib/demo/personas";
import { saleMarkCents, toOptimizeInput } from "./support";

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
    const calmEngine = optimizeFunding(toOptimizeInput(jordanPersona));
    const stressedEngine = optimizeFunding(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }),
    );
    const calmKey = calmEngine.plan.actions
      .map((action) => `${action.kind}:${action.sourceId}:${action.amountCents}`)
      .join("|");
    const stressedKey = stressedEngine.plan.actions
      .map((action) => `${action.kind}:${action.sourceId}:${action.amountCents}`)
      .join("|");
    expect(stressed.stress.outcome).toBe(calmKey === stressedKey ? "informational" : "reranked");
    const winner = stressed.strategies.find((strategy) => strategy.recommended);
    expect(winner?.id).toBe(stressedEngine.plan.id);
    expect(winner?.costCents).toBe(stressedEngine.plan.estimatedCostCents);
    expect(winner?.funded).toBe(stressedEngine.plan.status !== "infeasible");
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
    const stressedEngine = optimizeFunding(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }),
    );
    expect(winner?.id).toBe(stressedEngine.plan.id);
    expect(winner?.costCents).toBe(stressedEngine.plan.estimatedCostCents);
    expect(winner?.title).toBe(
      winner?.sources.length === 1
        ? winner.sources[0]?.label
        : winner?.sources.map((source) => source.label).join(" and "),
    );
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
    expect(stockRow?.note).toBe(`was ${formatUsd(cents(calmStocks)).replace(/\.00$/, "")}`);
    expect(cryptoRow?.note).toBe(`was ${formatUsd(cents(calmCrypto)).replace(/\.00$/, "")}`);
    expect(stockRow?.amountCents).toBe(stressed.stress.securitiesAfterCents);

    const lineAccount = jordanPersona.accounts.find((account) => account.kind === "line_of_credit");
    const calmLine = view.snapshot.find((row) => row.id === lineAccount?.id);
    const stressedLine = stressed.snapshot.find((row) => row.id === lineAccount?.id);
    expect(calmLine?.amountCents).toBe(lineAccount?.availableCreditCents);
    expect(stressedLine?.amountCents).toBe(stressed.stress.capacityAfterCents);
    expect(stressedLine?.amountCents).toBeLessThan(calmLine?.amountCents ?? 0);
    expect(stressedLine?.note).toBe(`was $60,000, ${calmLine?.note}`);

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

  it("haircuts each investment and the borrowing room by the engine formula", () => {
    const drop = 0.75;
    const stressed = studio({ marketShockPct: -25, requestId: "formula" });
    const brokerage = jordanPersona.accounts.find((account) => account.id === "jordan-brokerage");
    const line = jordanPersona.accounts.find((account) => account.id === "jordan-sbloc");
    expect(brokerage?.marketValueCents).toBeDefined();
    expect(line?.availableCreditCents).toBeDefined();
    expect(line?.apr).toBeDefined();
    expect(line?.creditTerms?.maxLtv).toBeDefined();
    if (!brokerage?.marketValueCents || !line?.availableCreditCents || line.apr === undefined) {
      return;
    }
    const maxLtv = line.creditTerms?.maxLtv;
    expect(maxLtv).toBe(0.5);
    if (maxLtv === undefined) return;

    expect(stressed.stress.investments).toHaveLength(
      jordanPersona.holdings.reduce((count, holding) => count + holding.lots.length, 0),
    );
    for (const holding of jordanPersona.holdings) {
      const unitAfter = applyRatio(holding.unitPriceCents, drop);
      for (const lot of holding.lots) {
        const ticks = parseQuantity(lot.quantity);
        const before = proceedsForQuantity(ticks, holding.unitPriceCents);
        const after = proceedsForQuantity(ticks, unitAfter);
        const row = stressed.stress.investments.find((item) => item.id === lot.id);
        expect(before).toBe(holding.estimatedMarketValueCents);
        expect(after).toBe(applyRatio(before, drop));
        expect(row?.beforeCents).toBe(before);
        expect(row?.afterCents).toBe(after);
        expect(after).toBeLessThan(before);
      }
    }

    const eligible = brokerage.marketValueCents;
    const limit = line.availableCreditCents;
    const calmCapacity = Math.min(limit, applyRatioFloor(eligible, maxLtv));
    const stressedCollateral = applyRatioFloor(eligible, drop);
    const stressedCapacity = Math.min(limit, applyRatioFloor(stressedCollateral, maxLtv));
    expect(calmCapacity).toBe(6_000_000);
    expect(stressedCollateral).toBe(10_875_000);
    expect(stressedCapacity).toBe(5_437_500);
    expect(stressed.stress.securitiesBeforeCents).toBe(eligible);
    expect(stressed.stress.securitiesAfterCents).toBe(stressedCollateral);
    expect(stressed.stress.capacityBeforeCents).toBe(calmCapacity);
    expect(stressed.stress.capacityAfterCents).toBe(stressedCapacity);

    const quote = quoteExistingDraw(line, cents(0), annualRate(line.apr), 180, 0.25, [
      { accountId: brokerage.id, marketValueCents: eligible },
    ]);
    expect(quote.stressedCapacityCents).toBe(stressedCapacity);

    const listed = enumerateFundingSources(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }),
    );
    for (const row of stressed.stress.investments) {
      expect(listed.sources.find((source) => source.id === row.id)?.availableCents).toBe(
        row.afterCents,
      );
      expect(stressed.diagram.find((node) => node.id === row.id)?.balanceCents).toBe(
        row.afterCents,
      );
    }
    const engine = optimizeFunding(toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }));
    const winner = stressed.strategies.find((strategy) => strategy.recommended);
    expect(winner?.id).toBe(engine.plan.id);
    expect(winner?.costCents).toBe(engine.plan.estimatedCostCents);
  });

  it("returns the same output when the same inputs run again", () => {
    const requests = [
      { requestId: "repeat" },
      { requestId: "repeat", marketShockPct: -25 as const },
      { requestId: "repeat", marketShockPct: -25 as const, protectedSymbols: ["SCN-B"] },
      { requestId: "repeat", excludeBorrowing: true },
    ];
    for (const request of requests) {
      expect(analyzeCapitalStudio(request)).toEqual(analyzeCapitalStudio(request));
    }
    const calm = toOptimizeInput(jordanPersona);
    const shocked = toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 });
    expect(optimizeFunding(calm)).toEqual(optimizeFunding(calm));
    expect(optimizeFunding(shocked)).toEqual(optimizeFunding(shocked));
  });

  it("names the sale and the blend from the amounts the engine used", () => {
    const sale = view.strategies.find((strategy) => strategy.specId === "cash-and-tax-lot-sale");
    const blend = view.strategies.find((strategy) => strategy.specId === "hybrid-cash-sale-line");
    const sold = sale?.sources.find((source) => source.kind === "security");
    expect(sale?.explanation).toBe(
      `Short-term capital gains tax on selling ${formatUsd(cents(sold?.amountCents ?? 0)).replace(/\.00$/, "")} of ${sold?.label}.`,
    );
    expect(sale?.costCents).toBe(sale?.taxCents);
    const borrowed = blend?.sources
      .filter((source) => source.kind === "credit")
      .reduce((sum, source) => sum + source.amountCents, 0);
    const blendSold = blend?.sources
      .filter((source) => source.kind === "security" || source.kind === "crypto")
      .reduce((sum, source) => sum + source.amountCents, 0);
    const blendName = blend?.sources.find((source) => source.kind === "security")?.label;
    expect(blend?.explanation).toBe(
      `Borrows ${formatUsd(cents(borrowed ?? 0)).replace(/\.00$/, "")} and sells ${formatUsd(cents(blendSold ?? 0)).replace(/\.00$/, "")} of ${blendName}. Interest ${formatUsd(cents(blend?.interestCents ?? 0))}. Tax ${formatUsd(cents(blend?.taxCents ?? 0))}.`,
    );
    expect((blend?.interestCents ?? 0) + (blend?.taxCents ?? 0)).toBe(blend?.costCents);

    const stressed = studio({ marketShockPct: -25 });
    const stressedBlend = stressed.strategies.find(
      (strategy) => strategy.specId === "hybrid-cash-sale-line",
    );
    const stressedBorrowed = stressedBlend?.sources
      .filter((source) => source.kind === "credit")
      .reduce((sum, source) => sum + source.amountCents, 0);
    const stressedSold = stressedBlend?.sources
      .filter((source) => source.kind === "security" || source.kind === "crypto")
      .reduce((sum, source) => sum + source.amountCents, 0);
    expect(stressedBlend?.explanation).toContain(
      `Borrows ${formatUsd(cents(stressedBorrowed ?? 0)).replace(/\.00$/, "")}`,
    );
    expect(stressedBlend?.explanation).toContain(
      `sells ${formatUsd(cents(stressedSold ?? 0)).replace(/\.00$/, "")}`,
    );
    expect(stressedBlend?.explanation).toContain(
      `Interest ${formatUsd(cents(stressedBlend?.interestCents ?? 0))}`,
    );
    expect(stressedBlend?.explanation).toContain(
      `Tax ${formatUsd(cents(stressedBlend?.taxCents ?? 0))}`,
    );
    expect((stressedBlend?.interestCents ?? 0) + (stressedBlend?.taxCents ?? 0)).toBe(
      stressedBlend?.costCents,
    );
  });

  it("returns to the securities line when the optimizer cannot sell the stressed lot", () => {
    const holding = jordanPersona.holdings.find((row) => row.symbol === "SCN-B");
    expect(holding).toBeDefined();
    if (!holding) return;
    const policy = assetPolicySchema.parse({
      id: "capital-studio-protect-scn-b",
      sessionId: "capital-studio",
      scope: "all_accounts",
      instrumentKey: canonicalInstrumentKey(holding.assetKind, holding.symbol),
      instrumentKind: holding.assetKind,
      rule: "never_sell",
      collateralDisposition: "exclude",
      enabled: true,
      createdBy: "user",
      confirmedAt: "2026-10-24T00:00:00.000Z",
      createdAt: "2026-10-24T00:00:00.000Z",
      updatedAt: "2026-10-24T00:00:00.000Z",
      version: 1,
    });
    const open = optimizeFunding(toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }));
    const lockedEngine = optimizeFunding(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25, assetPolicies: [policy] }),
    );
    expect(open.plan.actions.some((action) => action.sourceId === "jordan-lot-b")).toBe(true);
    expect(lockedEngine.plan.actions.some((action) => action.kind === "existing_credit_line")).toBe(
      true,
    );
    expect(lockedEngine.plan.actions.some((action) => action.sourceId === "jordan-lot-b")).toBe(
      false,
    );
    expect(lockedEngine.plan.estimatedCostCents).toBe(187_397);
    const view = studio({ marketShockPct: -25, protectedSymbols: ["SCN-B"] });
    const winner = view.strategies.find((strategy) => strategy.recommended);
    expect(winner?.id).toBe(lockedEngine.plan.id);
    expect(winner?.sources.some((source) => source.kind === "credit")).toBe(true);
    expect(winner?.sources.some((source) => source.symbol === "SCN-B")).toBe(false);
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

  it("draws every asset and each funded plan's flows sum to the goal", () => {
    expect(view.diagram.map((node) => node.label)).toEqual([
      "Checking",
      "Savings",
      "Index fund, lot A (stock)",
      "Tech stock, lot B (stock)",
      "Bitcoin (crypto)",
      "Ether (crypto)",
      "Securities line",
      "Home equity",
    ]);
    const flowingIds = (specId: string) => {
      const strategy = view.strategies.find((row) => row.specId === specId);
      expect(strategy?.funded).toBe(true);
      const rows = composeDiagram(view.diagram, strategy ?? null);
      const sum = rows.reduce((total, row) => total + (row.flowCents ?? 0), 0);
      expect(sum).toBe(view.goalCents);
      expect(rows.filter((row) => row.flowCents === null).every((row) => row.reason)).toBe(true);
      return rows.filter((row) => row.flowCents !== null).map((row) => row.id);
    };
    expect(flowingIds("existing-line")).toEqual(["jordan-sbloc"]);
    expect(flowingIds("hybrid-cash-sale-line").sort()).toEqual(
      ["jordan-lot-b", "jordan-sbloc"].sort(),
    );
    expect(flowingIds("cash-and-tax-lot-sale")).toEqual(["jordan-lot-b"]);
    const idle = composeDiagram(
      view.diagram,
      view.strategies.find((row) => row.specId === "existing-line") ?? null,
    );
    expect(idle.find((row) => row.id === "jordan-checking")?.reason).toBe("reserve stays put");
    expect(idle.find((row) => row.id === "jordan-savings")?.reason).toBe("reserve stays put");
    expect(idle.find((row) => row.id === "jordan-home")?.reason).toBe("not used");
  });

  it("states simple interest that matches the engine formula", () => {
    for (const specId of ["existing-line", "hybrid-cash-sale-line"] as const) {
      const strategy = view.strategies.find((row) => row.specId === specId);
      const borrowing = strategy?.borrowing;
      expect(borrowing).toBeTruthy();
      if (!borrowing || !strategy) continue;
      const priced = simpleInterestCents(
        cents(borrowing.principalCents),
        annualRate(borrowing.annualRate),
        borrowing.days,
      );
      expect(priced).toBe(borrowing.interestCents);
      expect(strategy.interestCents).toBe(priced);
      expect(borrowing.days).toBe(180);
      expect(borrowing.months).toBe(6);
      expect(borrowing.annualRate).toBe(0.095);
      expect(borrowing.summary).toContain("180 days");
      expect(borrowing.summary).toMatch(/simple interest/i);
      expect(borrowing.summary).toMatch(/no repayment is scheduled/i);
      expect(borrowing.formula).toContain(
        `${formatUsd(cents(borrowing.principalCents)).replace(/\.00$/, "")} × 9.5% APR × 180/365 = ${formatUsd(cents(priced))}`,
      );
      expect(borrowing.formula).toMatch(/not compound/i);
      expect(borrowing.repayment).toMatch(/does not schedule a repayment/i);
      expect(borrowing.repayment).toMatch(/stipend/i);
      expect(borrowing.repayment).not.toMatch(/lump sum at day 180 pays/i);
    }
    const sale = view.strategies.find((row) => row.specId === "cash-and-tax-lot-sale");
    expect(sale?.borrowing).toBeNull();
  });

  it("tells why the loan wins, then the loss sale, then the return to the loan", () => {
    expect(view.narrative).toContain("Why the loan wins");
    expect(view.narrative).toContain("$1,873.97");
    expect(view.narrative).toContain("$2,112.00");
    expect(view.narrative).toContain("$1,992.99");
    expect(view.narrative).toContain("180 days");
    expect(view.narrative).toMatch(/reserves/i);
    expect(view.approvalNote).toMatch(/needs approval/i);
    expect(view.approvalNote).toMatch(
      /not pay the tuition|tuition is not paid|does not pay|pays the tuition/i,
    );

    const stressed = studio({ marketShockPct: -25 });
    const winner = stressed.strategies.find((strategy) => strategy.recommended);
    const stressedEngine = optimizeFunding(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }),
    );
    expect(winner?.id).toBe(stressedEngine.plan.id);
    expect(winner?.costCents).toBe(stressedEngine.plan.estimatedCostCents);
    const sold = winner?.sources.find(
      (source) => source.kind === "security" || source.kind === "crypto",
    );
    const mark = stressed.stress.investments.find((row) => row.id === sold?.sourceId);
    const basis = jordanPersona.holdings
      .flatMap((holding) => holding.lots)
      .find((lot) => lot.id === sold?.sourceId)?.remainingCostBasisCents;
    expect(sold?.label).toBeTruthy();
    expect(mark).toBeTruthy();
    expect(basis).toBeDefined();
    expect(stressed.narrative).toContain(sold?.label ?? "");
    expect(stressed.narrative).toContain(formatUsd(cents(winner?.costCents ?? 0)));
    expect(stressed.narrative).toContain(
      formatUsd(cents(mark?.afterCents ?? 0)).replace(/\.00$/, ""),
    );
    expect(stressed.narrative).toContain(formatUsd(cents(basis ?? 0)).replace(/\.00$/, ""));
    expect(stressed.narrative).toContain(
      `selling ${formatUsd(cents(sold?.amountCents ?? 0)).replace(/\.00$/, "")}`,
    );
    expect(stressed.narrative).toMatch(/no capital-gains tax/i);
    expect(stressed.narrative).toContain("$1,873.97");
    expect(stressed.narrative).toContain(`Protect ${sold?.label}`);
    expect(stressed.narrative).toMatch(/loan comes back/i);
    expect(stressed.narrative).not.toMatch(/after Borrowing/);
    const stressedFlows = composeDiagram(stressed.diagram, winner ?? null).filter(
      (row) => row.flowCents !== null,
    );
    expect(stressedFlows.map((row) => row.id).sort()).toEqual(
      (winner?.sources.map((source) => source.sourceId) ?? []).sort(),
    );
    expect(stressedFlows.reduce((sum, row) => sum + (row.flowCents ?? 0), 0)).toBe(
      stressed.goalCents,
    );
    expect(stressed.diagram.find((node) => node.id === "jordan-sbloc")?.balanceCents).toBe(
      5_437_500,
    );

    const locked = studio({ marketShockPct: -25, protectedSymbols: ["SCN-B"] });
    const returned = locked.strategies.find((strategy) => strategy.recommended);
    expect(returned?.specId).toBe("existing-line");
    expect(returned?.costCents).toBe(187_397);
    expect(locked.narrative).toMatch(/goes back/i);
    expect(locked.narrative).toContain("Tech stock, lot B (stock)");
    expect(locked.narrative).toContain("$1,873.97");
    expect(composeDiagram(locked.diagram, returned ?? null).find((row) => row.flowCents)?.id).toBe(
      "jordan-sbloc",
    );
  });

  it("excludes the securities line and recommends the taxed sale", () => {
    const lockedOut = studio({ excludeBorrowing: true });
    const winner = lockedOut.strategies.find((strategy) => strategy.recommended);
    expect(winner?.specId).toBe("cash-and-tax-lot-sale");
    expect(winner?.sources.map((source) => source.sourceId)).toEqual(["jordan-lot-b"]);
    expect(winner?.taxCents).toBe(211_200);
    expect(winner?.costCents).toBe(211_200);
    expect(winner?.sources.some((source) => source.kind === "credit")).toBe(false);
    expect(
      lockedOut.strategies.every((strategy) =>
        strategy.sources.every((source) => source.kind !== "credit"),
      ),
    ).toBe(true);
    expect(lockedOut.featuredSpecIds).not.toContain("existing-line");
    expect(lockedOut.narrative).toMatch(/borrowing is off/i);
    expect(lockedOut.narrative).toContain("$2,112.00");
    const rows = composeDiagram(lockedOut.diagram, winner ?? null);
    expect(rows.reduce((sum, row) => sum + (row.flowCents ?? 0), 0)).toBe(lockedOut.goalCents);
    expect(rows.find((row) => row.id === "jordan-sbloc")?.reason).toMatch(/borrowing is off/i);

    const withBitcoin = studio({ excludeBorrowing: true, protectedSymbols: ["BTC"] });
    expect(withBitcoin.strategies.find((strategy) => strategy.recommended)?.taxCents).toBe(211_200);
    expect(withBitcoin.diagram.find((node) => node.symbol === "BTC")?.idleReason).toBe("protected");

    const otherLot = studio({ excludeBorrowing: true, protectedSymbols: ["SCN-B"] });
    const sale = otherLot.strategies.find((strategy) => strategy.recommended);
    expect(sale?.sources.some((source) => source.symbol === "SCN-A")).toBe(true);
    expect(sale?.taxCents).toBe(484_000);
    expect(sale?.sources.some((source) => source.kind === "credit")).toBe(false);

    const none = studio({
      excludeBorrowing: true,
      protectedSymbols: ["SCN-A", "SCN-B", "BTC", "ETH"],
    });
    expect(none.featuredSpecIds).toEqual([]);
    expect(none.narrative).toMatch(/no mix covers/i);
  });

  it("grounds the chat on the plan on screen", () => {
    const showing = linesFromStudio(view, "cash-and-tax-lot-sale").join("\n");
    expect(showing).toContain("Showing: Tech stock, lot B (stock)");
    expect(showing).toContain("Showing source Tech stock, lot B (stock): $40,000");
    expect(showing).toContain("$2,112");
    expect(showing).toMatch(/Recommendation: Securities line/);
    expect(showing).toContain("Why the loan wins");

    const borrowed = linesFromStudio(view, "existing-line").join("\n");
    expect(borrowed).toContain("$40,000 × 9.5% APR × 180/365 = $1,873.97");
    expect(borrowed).toMatch(/does not schedule a repayment/i);

    const noBorrow = linesFromStudio(
      studio({ excludeBorrowing: true }),
      "cash-and-tax-lot-sale",
    ).join("\n");
    expect(noBorrow).toContain("Showing: Tech stock, lot B (stock)");
    expect(noBorrow).toContain("$2,112");
    expect(noBorrow).not.toMatch(/Recommendation: Securities line/);
    expect(noBorrow).toMatch(/securities line is excluded/i);
  });

  it("drops a response that is not the latest request", () => {
    expect(acceptStudioResponse("a", "a", "a")).toBe(true);
    expect(acceptStudioResponse("a", "b", "a")).toBe(false);
    expect(acceptStudioResponse("a", "a", "b")).toBe(false);
  });
});
