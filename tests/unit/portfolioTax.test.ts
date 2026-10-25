/**
 * @module
 * Illustrative tax buckets, the long-term boundary, and the portfolio book.
 *
 * Jordan's published costs stay the oracle. These tests do not resize
 * `optimizeFunding`.
 */
import { describe, expect, it } from "vitest";
import { cents, isoDate, type Holding } from "@/lib/contracts";
import { alexPersona, jordanPersona } from "@/lib/demo";
import {
  DEFAULT_COST_ASSUMPTIONS,
  applyRatio,
  buildPortfolioBreakdown,
  getEffectiveAssetRestrictions,
  isLongTermHolding,
  nearLongTermInsights,
  rankLiquidationCandidates,
  summarizeFundingPlanSales,
  summarizeIllustrativeTax,
  turnsLongTermOn,
  type IllustrativeSaleLot,
} from "@/lib/finance";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import { decide, toOptimizeInput } from "./support";

const AS_OF = isoDate("2026-10-24");

function lot(
  overrides: Partial<IllustrativeSaleLot> &
    Pick<IllustrativeSaleLot, "lotId" | "realizedGainCents" | "longTerm" | "grossProceedsCents">,
): IllustrativeSaleLot {
  return {
    symbol: "SCN",
    acquiredOn: isoDate("2020-01-01"),
    quantitySold: "1",
    basisAllocatedCents:
      overrides.realizedGainCents === null
        ? null
        : overrides.grossProceedsCents - overrides.realizedGainCents,
    feesCents: 0,
    estimatedTaxCents: null,
    selectionReason: "Test lot.",
    ...overrides,
  };
}

describe("illustrative tax buckets", () => {
  it("treats day 365 as short-term and the next day as long-term", () => {
    const acquired = isoDate("2025-10-24");
    expect(isLongTermHolding(acquired, isoDate("2026-10-24"))).toBe(false);
    expect(isLongTermHolding(acquired, isoDate("2026-10-25"))).toBe(true);
    expect(turnsLongTermOn(acquired)).toBe("2026-10-25");
    expect(DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays).toBe(365);
  });

  it("offsets a loss only inside its holding-period bucket and does not refund it", () => {
    const mixed = summarizeIllustrativeTax(
      [
        lot({
          lotId: "lt-gain",
          realizedGainCents: 10_000,
          longTerm: true,
          grossProceedsCents: 20_000,
        }),
        lot({
          lotId: "st-loss",
          realizedGainCents: -4_000,
          longTerm: false,
          grossProceedsCents: 6_000,
        }),
        lot({
          lotId: "lt-loss",
          realizedGainCents: -1_000,
          longTerm: true,
          grossProceedsCents: 4_000,
        }),
      ],
      { lossOffsetWithinBucket: true, sizesToAfterTaxNet: false },
    );
    expect(mixed.longTermGainCents).toBe(9_000);
    expect(mixed.shortTermGainCents).toBe(-4_000);
    expect(mixed.longTermTaxCents).toBe(applyRatio(9_000, 0.15));
    expect(mixed.shortTermTaxCents).toBe(0);
    expect(mixed.estimatedTaxCents).toBe(applyRatio(9_000, 0.15));
    expect(mixed.afterTaxNetCents).toBe(30_000 - (mixed.estimatedTaxCents ?? 0));
    expect(mixed.lots.find((row) => row.lotId === "st-loss")?.estimatedTaxCents).toBe(0);
    const lossOnly = summarizeIllustrativeTax(
      [lot({ lotId: "loss", realizedGainCents: -500, longTerm: true, grossProceedsCents: 1_000 })],
      { lossOffsetWithinBucket: true, sizesToAfterTaxNet: false },
    );
    expect(lossOnly.estimatedTaxCents).toBe(0);
    expect(lossOnly.afterTaxNetCents).toBe(1_000);
  });

  it("taxes each positive gain when loss offset is off", () => {
    const summary = summarizeIllustrativeTax(
      [
        lot({
          lotId: "gain",
          realizedGainCents: 10_000,
          longTerm: true,
          grossProceedsCents: 20_000,
        }),
        lot({
          lotId: "loss",
          realizedGainCents: -4_000,
          longTerm: true,
          grossProceedsCents: 6_000,
        }),
      ],
      { lossOffsetWithinBucket: false, sizesToAfterTaxNet: true },
    );
    expect(summary.estimatedTaxCents).toBe(applyRatio(10_000, 0.15));
    expect(summary.sizesToAfterTaxNet).toBe(true);
  });

  it("withholds tax when basis is missing", () => {
    const summary = summarizeIllustrativeTax(
      [
        lot({
          lotId: "unknown",
          realizedGainCents: null,
          longTerm: null,
          grossProceedsCents: 5_000,
          basisAllocatedCents: null,
        }),
      ],
      { lossOffsetWithinBucket: true, sizesToAfterTaxNet: false },
    );
    expect(summary.estimatedTaxCents).toBeNull();
    expect(summary.afterTaxNetCents).toBeNull();
    expect(summary.disclaimer).toBe("Illustrative federal estimate, not tax advice.");
  });

  it("prices a lot one day before it turns long-term", () => {
    const acquired = isoDate("2025-10-24");
    const insights = nearLongTermInsights(
      [
        {
          lotId: "edge",
          symbol: "EDGE",
          acquiredOn: acquired,
          quantity: "1",
          unitPriceCents: 200,
          remainingCostBasisCents: 100,
        },
      ],
      isoDate("2026-10-24"),
    );
    expect(insights).toHaveLength(1);
    expect(insights[0]?.turnsLongTermOn).toBe("2026-10-25");
    expect(insights[0]?.daysRemaining).toBe(1);
    expect(insights[0]?.illustrativeTaxSavingsCents).toBe(
      applyRatio(100, 0.22) - applyRatio(100, 0.15),
    );
    expect(insights[0]?.sentence).toContain("turns long-term on 2026-10-25");
    expect(insights[0]?.sentence).toContain("EDGE");
    const already = nearLongTermInsights(
      [
        {
          lotId: "edge",
          symbol: "EDGE",
          acquiredOn: acquired,
          quantity: "1",
          unitPriceCents: 200,
          remainingCostBasisCents: 100,
        },
      ],
      isoDate("2026-10-25"),
    );
    expect(already).toHaveLength(0);
  });
});

describe("funding sales stay on gross proceeds", () => {
  const input = toOptimizeInput(jordanPersona);
  const decision = decide(jordanPersona);
  const snapshot = normalizeSnapshot(input);

  it("matches the sale candidate's illustrative tax without resizing the sale", () => {
    const sale = decision.candidates.find((plan) => plan.id.includes("cash-and-tax-lot-sale"));
    expect(sale).toBeDefined();
    const summary = summarizeFundingPlanSales(snapshot, sale!);
    expect(summary).not.toBeNull();
    expect(summary?.sizesToAfterTaxNet).toBe(false);
    expect(summary?.estimatedTaxCents).toBe(211_200);
    expect(summary?.estimatedTaxCents).toBe(sale?.costBreakdown.capital_gains_tax);
    expect(summarizeFundingPlanSales(snapshot, decision.plan)).toBeNull();
    const gross = sale!.actions
      .filter((action) => action.kind === "sell_security" || action.kind === "sell_crypto")
      .reduce((sum, action) => sum + action.amountCents, 0);
    expect(summary?.grossProceedsCents).toBe(gross);
    expect(summary?.afterTaxNetCents).toBe(gross - 211_200);
    expect(summary?.afterTaxNetCents).toBeLessThan(gross);
    expect(summary?.lots.some((row) => row.lotId === "jordan-lot-b")).toBe(true);
    expect(summary?.lots.find((row) => row.lotId === "jordan-lot-b")?.longTerm).toBe(false);
    expect(summary?.disclaimer).toContain("not tax advice");
    expect(summary?.federalLongTermRate).toBe(DEFAULT_COST_ASSUMPTIONS.longTermCapitalGainsRate);
    expect(summary?.federalShortTermRate).toBe(DEFAULT_COST_ASSUMPTIONS.shortTermCapitalGainsRate);
  });

  it("matches every sale candidate's capital-gains line, including the 25% stress", () => {
    for (const plan of decision.candidates) {
      const summary = summarizeFundingPlanSales(snapshot, plan);
      const sells = plan.actions.some(
        (action) => action.kind === "sell_security" || action.kind === "sell_crypto",
      );
      if (!sells) {
        expect(summary).toBeNull();
        continue;
      }
      expect(summary?.estimatedTaxCents).toBe(plan.costBreakdown.capital_gains_tax ?? 0);
      expect(summary?.sizesToAfterTaxNet).toBe(false);
    }
    const stressed = decide(jordanPersona, { stressMarketDrop: 0.25 });
    const stressedSnapshot = normalizeSnapshot(
      toOptimizeInput(jordanPersona, { stressMarketDrop: 0.25 }),
    );
    for (const plan of stressed.candidates) {
      const summary = summarizeFundingPlanSales(stressedSnapshot, plan);
      if (!summary) continue;
      expect(summary.estimatedTaxCents).toBe(plan.costBreakdown.capital_gains_tax ?? 0);
    }
    expect(decision.plan.estimatedCostCents).toBe(187_397);
    expect(stressed.plan.estimatedCostCents).not.toBeUndefined();
  });
});

describe("portfolio breakdown", () => {
  it("splits Ishayu by cash, ETF, and crypto with seed marks and short-term lots", () => {
    const book = buildPortfolioBreakdown({
      asOfDate: jordanPersona.asOfDate,
      accounts: jordanPersona.accounts,
      holdings: jordanPersona.holdings,
      policies: [],
      allowSales: jordanPersona.policy.allowSales,
      propertyCount: jordanPersona.properties.length,
    });
    expect(book.totalMarketValueCents).toBe(17_500_000);
    expect(book.classes.map((row) => row.assetClass).sort()).toEqual(["cash", "crypto", "etf"]);
    expect(book.classes.reduce((sum, row) => sum + row.weightBps, 0)).toBe(10_000);
    expect(book.holdings.reduce((sum, row) => sum + row.concentrationBps, 0)).toBe(10_000);
    const lotA = book.holdings.find((row) => row.symbol === "SCN-A");
    expect(lotA?.marketValueCents).toBe(7_000_000);
    expect(lotA?.costBasisCents).toBe(3_150_000);
    expect(lotA?.unrealizedGainCents).toBe(3_850_000);
    expect(lotA?.policy).toBe("sellable");
    expect(lotA?.valuationProvenance).toBe("seed");
    expect(lotA?.lots[0]?.holdingPeriod).toBe("short_term");
    expect(lotA?.lots[0]?.acquiredOn).toBe("2026-03-02");
    expect(book.nearLongTerm).toHaveLength(0);
    expect(book.propertyOmitted).toBe(true);
    expect(book.hhi).not.toBeNull();
    expect(book.disclaimer).toBe("Illustrative federal estimate, not tax advice.");
  });

  it("keeps Alex's brokerage restricted because sales are not allowed", () => {
    const book = buildPortfolioBreakdown({
      asOfDate: alexPersona.asOfDate,
      accounts: alexPersona.accounts,
      holdings: alexPersona.holdings,
      policies: [],
      allowSales: alexPersona.policy.allowSales,
      propertyCount: 0,
    });
    const fund = book.holdings.find((row) => row.symbol === "SCN-FUND");
    expect(fund?.policy).toBe("restricted");
    expect(fund?.policyWhy).toContain("allowSales");
    expect(fund?.unrealizedGainCents).toBe(0);
    expect(fund?.lots[0]?.holdingPeriod).toBe("long_term");
  });

  it("labels a public-market observation as live Alpaca and a never-sell rule by name", () => {
    const holding: Holding = {
      ...jordanPersona.holdings[0]!,
      symbol: "NVDA",
      observation: {
        origin: "public_market_data",
        observedAt: "2026-10-24T00:00:00.000Z",
        verification: "estimated",
      },
    };
    const policyId = "pol-nvda";
    const book = buildPortfolioBreakdown({
      asOfDate: AS_OF,
      accounts: [],
      holdings: [holding],
      policies: [
        {
          id: policyId,
          sessionId: "sess",
          scope: "holding",
          holdingId: holding.id,
          instrumentKey: "US_EQUITY:NVDA",
          instrumentKind: "etf",
          rule: "never_sell",
          collateralDisposition: "exclude",
          enabled: true,
          createdBy: "user",
          confirmedAt: "2026-10-24T00:00:00.000Z",
          createdAt: "2026-10-24T00:00:00.000Z",
          updatedAt: "2026-10-24T00:00:00.000Z",
          version: 1,
        },
      ],
      allowSales: true,
      propertyCount: 0,
    });
    expect(book.holdings[0]?.valuationProvenance).toBe("live_alpaca");
    expect(book.holdings[0]?.valuationMethod).toBe("Live Alpaca");
    expect(book.holdings[0]?.policy).toBe("never_sell");
  });
});

describe("liquidation sizes to after-tax net", () => {
  it("raises gross above the need when illustrative tax is positive", () => {
    const holding: Holding = {
      id: "hold-gain",
      accountId: "brokerage",
      assetKind: "etf",
      symbol: "SCN-GAIN",
      units: "10",
      unitPriceCents: cents(10_000),
      estimatedMarketValueCents: cents(100_000),
      lots: [
        {
          id: "lot-gain",
          acquiredOn: isoDate("2020-01-02"),
          quantity: "10",
          remainingCostBasisCents: cents(50_000),
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: {
        origin: "scenario",
        observedAt: "2026-10-24T00:00:00.000Z",
        verification: "estimated",
      },
    };
    const need = 10_000;
    const ranking = rankLiquidationCandidates({
      snapshotVersion: 1,
      holdings: [holding],
      policies: [],
      restrictions: getEffectiveAssetRestrictions({ holdings: [holding] }, []),
      marketObservations: [],
      netCashNeedCents: need,
      cashNeededOn: isoDate("2026-12-21"),
      asOfDate: AS_OF,
      taxAssumptions: {
        federalLongTermRate: DEFAULT_COST_ASSUMPTIONS.longTermCapitalGainsRate,
        federalShortTermRate: DEFAULT_COST_ASSUMPTIONS.shortTermCapitalGainsRate,
        stateRate: 0,
        lossOffsetAssumed: false,
      },
      executionAssumptions: {
        equitySettlementBusinessDays: 1,
        cryptoAccessDays: 1,
        fixedFeeCents: 0,
      },
      objective: "lowest_modeled_cost",
    });
    const funded = ranking.candidates.find((candidate) => candidate.feasible);
    expect(funded).toBeDefined();
    expect(funded?.estimatedNetProceedsCents).toBeGreaterThanOrEqual(need);
    const gross = funded?.legs.reduce((sum, leg) => sum + leg.estimatedGrossCents, 0) ?? 0;
    const tax =
      funded?.legs.reduce((sum, leg) => sum + (leg.estimatedImmediateTaxCashCents ?? 0), 0) ?? 0;
    expect(tax).toBeGreaterThan(0);
    expect(gross - tax).toBe(funded?.estimatedNetProceedsCents);
    expect(gross).toBeGreaterThan(funded?.estimatedNetProceedsCents ?? gross);
  });
});

describe("tax advice copy", () => {
  it("reads the FAQ rates from the engine defaults", async () => {
    const { illustrativeTaxFacts, taxAdviceAnswer } = await import("@/app/illustrativeTaxCopy");
    const facts = illustrativeTaxFacts();
    const answer = taxAdviceAnswer(facts);
    expect(facts.shortTermPercent).toBe("22");
    expect(facts.longTermPercent).toBe("15");
    expect(facts.holdingDays).toBe(DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays);
    expect(answer).toContain("short-term at 22%");
    expect(answer).toContain("long-term at 15%");
    expect(answer).toContain(`held over ${facts.holdingDays} days`);
    expect(answer).toContain("same holding-period bucket");
    expect(answer.toLowerCase()).not.toContain("not computed");
    expect(answer).toContain("not tax advice");
  });
});
