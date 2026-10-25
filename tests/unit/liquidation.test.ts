/**
 * @module
 * P11 and P13–P18 liquidation cases.
 *
 * Numbers come from `data/testing/portfolio-policy-fixtures.json`. Prices in
 * that file are scenario fixtures. The tests do not call a market-data vendor.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assetPolicySchema,
  cents,
  isoDate,
  type AssetPolicy,
  type Holding,
  type HoldingKind,
} from "@/lib/contracts";
import { parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import {
  ASSET_RULE_PRECEDENCE,
  MAX_LIQUIDATION_CANDIDATES,
  MIN_LOG_RETURNS,
  annualizedVolatilityFromCloses,
  getEffectiveAssetRestrictions,
  herfindahlIndex,
  rankLiquidationCandidates,
  type LiquidationMarketObservation,
  type LiquidationRanking,
  type RankLiquidationInput,
} from "@/lib/finance";

interface CompactHolding {
  id: string;
  symbol: string;
  assetKind: HoldingKind;
  units: string;
  unitPriceCents: number;
  basisCents: number;
  acquiredOn: string;
  lotId?: string;
  collateralPledged?: boolean;
  accountId?: string;
}

interface FixtureFile {
  cases: {
    P11: {
      netCashNeedCents: number;
      asOfDate: string;
      cashNeededOn: string;
      holdings: CompactHolding[];
    };
    P13: { netCashNeedCents: number; fixedFeeCents: number; holdings: CompactHolding[] };
    P14: {
      netCashNeedCents: number;
      basisUnavailableLotIds: string[];
      closeCount: number;
      holdings: CompactHolding[];
    };
    P15: {
      blocked: { netCashNeedCents: number; pledgedHoldingId: string };
      breakdown: {
        netCashNeedCents: number;
        units: string;
        pledgedUnits: string;
        unitPriceCents: number;
        outstandingBalanceCents: number;
        maxLtv: number;
        marketDrop: number;
      };
      decline: {
        netCashNeedCents: number;
        units: string;
        pledgedUnits: string;
        unitPriceCents: number;
        outstandingBalanceCents: number;
        maxLtv: number;
        marketDrop: number;
      };
    };
    P16: {
      asOfDate: string;
      cashNeededOn: string;
      laterDeadline: string;
      netCashNeedCents: number;
      equitySettlementBusinessDays: number;
    };
    P17: {
      closeCount: number;
      startDate: string;
      startCloseCents: number;
      netCashNeedCents: number;
    };
    P18: {
      netCashNeedCents: number;
      gainBasisCents: number;
      lossBasisCents: number;
      units: string;
      unitPriceCents: number;
    };
  };
}

const fixtures = JSON.parse(
  readFileSync(
    new URL("../../data/testing/portfolio-policy-fixtures.json", import.meta.url),
    "utf8",
  ),
) as FixtureFile;

function toHolding(row: CompactHolding): Holding {
  const ticks = parseQuantity(row.units);
  return {
    id: row.id,
    accountId: row.accountId ?? "brokerage",
    assetKind: row.assetKind,
    symbol: row.symbol,
    units: row.units,
    unitPriceCents: cents(row.unitPriceCents),
    estimatedMarketValueCents: cents(proceedsForQuantity(ticks, row.unitPriceCents)),
    lots: [
      {
        id: row.lotId ?? `${row.id}-lot`,
        acquiredOn: isoDate(row.acquiredOn),
        quantity: row.units,
        remainingCostBasisCents: cents(row.basisCents),
        eligibleForSpecificIdentification: true,
      },
    ],
    collateralPledged: row.collateralPledged ?? false,
    observation: {
      origin: "scenario",
      observedAt: "2026-10-24T00:00:00.000Z",
      verification: "estimated",
    },
  };
}

function policy(
  overrides: Partial<AssetPolicy> &
    Pick<AssetPolicy, "id" | "instrumentKey" | "instrumentKind" | "rule">,
): AssetPolicy {
  return assetPolicySchema.parse({
    sessionId: "sess-liq",
    scope: "holding",
    collateralDisposition:
      overrides.rule === "never_sell" ? "exclude" : "separate_approval_required",
    enabled: true,
    createdBy: "user",
    confirmedAt: "2026-10-24T00:00:00.000Z",
    createdAt: "2026-10-24T00:00:00.000Z",
    updatedAt: "2026-10-24T00:00:00.000Z",
    version: 1,
    ...overrides,
  });
}

function input(
  overrides: Partial<RankLiquidationInput> &
    Pick<RankLiquidationInput, "holdings" | "netCashNeedCents">,
): RankLiquidationInput {
  const policies = overrides.policies ?? [];
  const restrictions =
    overrides.restrictions ??
    getEffectiveAssetRestrictions({ holdings: overrides.holdings }, policies);
  return {
    snapshotVersion: 1,
    marketObservations: [],
    cashNeededOn: "2026-12-21",
    asOfDate: "2026-10-24",
    taxAssumptions: {
      federalLongTermRate: 0.15,
      federalShortTermRate: 0.22,
      stateRate: 0,
      lossOffsetAssumed: false,
    },
    executionAssumptions: {
      equitySettlementBusinessDays: 1,
      cryptoAccessDays: 1,
      fixedFeeCents: 0,
    },
    objective: "lowest_modeled_cost",
    ...overrides,
    policies,
    restrictions,
  };
}

function feasible(ranking: LiquidationRanking) {
  return ranking.candidates.find((candidate) => candidate.feasible);
}

function closes(count: number, start: number): number[] {
  const series: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const swing = index % 2 === 0 ? 1 : 1.04;
    series.push(Math.round(start * swing * (1 + index / 1000)));
  }
  return series;
}

function observation(
  instrumentKey: string,
  assetKind: HoldingKind,
  priceCents: number,
  series: number[],
  dates?: string[],
): LiquidationMarketObservation {
  return {
    instrumentKey,
    assetKind,
    source: "scenario",
    provenance: "fixture",
    observedAt: "2026-10-24T00:00:00.000Z",
    retrievedAt: "2026-10-24T00:00:00.000Z",
    currency: "USD",
    priceCents,
    dailyClosesCents: series,
    ...(dates ? { dailyClosesDates: dates } : {}),
    status: "scenario",
  };
}

describe("rankLiquidationCandidates", () => {
  it("P11 ranks a lower-tax bundle ahead of a lower-concentration bundle", () => {
    const scenario = fixtures.cases.P11;
    const holdings = scenario.holdings.map(toHolding);
    const shared = {
      holdings,
      netCashNeedCents: scenario.netCashNeedCents,
      asOfDate: scenario.asOfDate,
      cashNeededOn: scenario.cashNeededOn,
    };
    const cost = rankLiquidationCandidates(input({ ...shared, objective: "lowest_modeled_cost" }));
    const diverse = rankLiquidationCandidates(
      input({ ...shared, objective: "preserve_diversification" }),
    );
    const costTop = feasible(cost);
    const diverseTop = feasible(diverse);
    expect(costTop).toBeDefined();
    expect(diverseTop).toBeDefined();
    expect(costTop?.id).not.toBe(diverseTop?.id);
    expect(costTop?.scoreComponents.immediateCashCostCents).toBeLessThan(
      diverseTop?.scoreComponents.immediateCashCostCents ?? Number.POSITIVE_INFINITY,
    );
    expect(diverseTop?.concentrationAfter ?? 1).toBeLessThan(costTop?.concentrationBefore ?? 0);
    expect(diverseTop?.concentrationAfter ?? 1).toBeLessThan(costTop?.concentrationAfter ?? 1);
    expect(cost.marketEvidenceStatus).toBe("scenario_only");
    expect(costTop?.legs.every((leg) => leg.priceProvenance === "fixture")).toBe(true);
    expect(costTop?.simulated).toBe(true);
  });

  it("P13 reports a net shortfall when tax and fees consume the gross", () => {
    const scenario = fixtures.cases.P13;
    const ranking = rankLiquidationCandidates(
      input({
        holdings: scenario.holdings.map(toHolding),
        netCashNeedCents: scenario.netCashNeedCents,
        executionAssumptions: {
          equitySettlementBusinessDays: 1,
          cryptoAccessDays: 1,
          fixedFeeCents: scenario.fixedFeeCents,
        },
      }),
    );
    const candidate = ranking.candidates[0];
    expect(candidate).toBeDefined();
    expect(candidate?.feasible).toBe(false);
    expect(candidate?.fundingShortfallCents).toBeGreaterThan(0);
    expect(candidate?.estimatedNetProceedsCents).toBeLessThan(scenario.netCashNeedCents);
    const leg = candidate?.legs[0];
    expect(leg?.estimatedGrossCents).toBe(scenario.netCashNeedCents);
    expect(leg?.estimatedNetProceedsCents).toBe(
      (leg?.estimatedGrossCents ?? 0) -
        (leg?.estimatedFeesAndSlippageCents ?? 0) -
        (leg?.estimatedImmediateTaxCashCents ?? 0),
    );
    expect(candidate?.scoreExplanation.join(" ")).toContain("not treated as funded");
  });

  it("P14 leaves tax and volatility unknown when basis or history is thin", () => {
    const scenario = fixtures.cases.P14;
    const holding = toHolding(scenario.holdings[0]!);
    const series = closes(scenario.closeCount, holding.unitPriceCents);
    expect(scenario.closeCount).toBeLessThan(MIN_LOG_RETURNS);
    const ranking = rankLiquidationCandidates(
      input({
        holdings: [holding],
        netCashNeedCents: scenario.netCashNeedCents,
        basisUnavailableLotIds: scenario.basisUnavailableLotIds,
        marketObservations: [
          observation("US_EQUITY:THIN", "stock", holding.unitPriceCents, series),
        ],
        objective: "balanced",
      }),
    );
    const candidate = ranking.candidates[0];
    expect(candidate?.legs[0]?.estimatedImmediateTaxCashCents).toBeNull();
    expect(candidate?.legs[0]?.estimatedNetProceedsCents).toBeNull();
    expect(candidate?.scoreComponents.immediateCashCostCents).toBeNull();
    expect(candidate?.scoreComponents.balancedScore).toBeNull();
    expect(candidate?.annualizedVolatilityBefore).toBeNull();
    expect(ranking.holdings[0]?.annualizedVolatility).toBeNull();
    expect(candidate?.scoreExplanation.join(" ")).toContain("unknown");
    expect(candidate?.feasible).toBe(false);
  });

  it("P15 blocks an unknown pledge and recomputes capacity after a decline", () => {
    const blocked = fixtures.cases.P15.blocked;
    const free = toHolding({
      id: "free",
      symbol: "FREE",
      assetKind: "stock",
      units: "20",
      unitPriceCents: 10000,
      basisCents: 200000,
      acquiredOn: "2020-01-15",
    });
    const pledged = toHolding({
      id: blocked.pledgedHoldingId,
      symbol: "LOCK",
      assetKind: "stock",
      units: "20",
      unitPriceCents: 10000,
      basisCents: 100000,
      acquiredOn: "2020-01-15",
      collateralPledged: true,
    });
    const blockedRanking = rankLiquidationCandidates(
      input({ holdings: [pledged, free], netCashNeedCents: blocked.netCashNeedCents }),
    );
    expect(blockedRanking.excluded).toContainEqual({
      instrumentKey: "US_EQUITY:LOCK",
      holdingId: blocked.pledgedHoldingId,
      reasonCode: "PLEDGED_NO_BREAKDOWN",
    });
    expect(
      blockedRanking.candidates.every((candidate) =>
        candidate.legs.every((leg) => leg.holdingId !== pledged.id),
      ),
    ).toBe(true);
    expect(feasible(blockedRanking)?.legs[0]?.holdingId).toBe("free");

    const detail = fixtures.cases.P15.breakdown;
    const lineHolding = toHolding({
      id: "line-stock",
      symbol: "LINE",
      assetKind: "stock",
      units: detail.units,
      unitPriceCents: detail.unitPriceCents,
      basisCents: 1_000_000,
      acquiredOn: "2020-01-15",
      collateralPledged: true,
    });
    const sized = rankLiquidationCandidates(
      input({
        holdings: [lineHolding],
        netCashNeedCents: detail.netCashNeedCents,
        pledges: [{ holdingId: lineHolding.id, pledgedUnits: detail.pledgedUnits }],
        collateralLines: [
          {
            id: "line",
            collateralHoldingIds: [lineHolding.id],
            outstandingBalanceCents: detail.outstandingBalanceCents,
            maxLtv: detail.maxLtv,
            marketDrop: detail.marketDrop,
          },
        ],
      }),
    );
    const winner = feasible(sized);
    expect(winner).toBeDefined();
    const sold = Number(winner?.legs[0]?.unitsToSell);
    expect(sold).toBeLessThanOrEqual(60);
    expect(winner?.collateralChecks[0]?.shortfall).toBe(false);
    expect(winner?.collateralChecks[0]?.capacityCents).toBeGreaterThan(
      detail.outstandingBalanceCents,
    );

    const drop = fixtures.cases.P15.decline;
    const declined = rankLiquidationCandidates(
      input({
        holdings: [
          toHolding({
            id: "line-stock",
            symbol: "LINE",
            assetKind: "stock",
            units: drop.units,
            unitPriceCents: drop.unitPriceCents,
            basisCents: 1_000_000,
            acquiredOn: "2020-01-15",
            collateralPledged: true,
          }),
        ],
        netCashNeedCents: drop.netCashNeedCents,
        pledges: [{ holdingId: "line-stock", pledgedUnits: drop.pledgedUnits }],
        collateralLines: [
          {
            id: "line",
            collateralHoldingIds: ["line-stock"],
            outstandingBalanceCents: drop.outstandingBalanceCents,
            maxLtv: drop.maxLtv,
            marketDrop: drop.marketDrop,
          },
        ],
      }),
    );
    expect(declined.candidates.every((candidate) => candidate.feasible === false)).toBe(true);
    expect(declined.candidates[0]?.hardConstraintViolations).toContain("COLLATERAL_SHORTFALL");
    expect(declined.candidates[0]?.collateralChecks[0]?.capacityCents).toBeLessThan(
      drop.outstandingBalanceCents,
    );
  });

  it("P16 rejects an equity sale that settles after the funding date", () => {
    const scenario = fixtures.cases.P16;
    const holdings = [
      toHolding({
        id: "late",
        symbol: "LATE",
        assetKind: "stock",
        units: "20",
        unitPriceCents: 10000,
        basisCents: 200000,
        acquiredOn: "2020-01-15",
      }),
    ];
    const rejected = rankLiquidationCandidates(
      input({
        holdings,
        netCashNeedCents: scenario.netCashNeedCents,
        asOfDate: scenario.asOfDate,
        cashNeededOn: scenario.cashNeededOn,
        executionAssumptions: {
          equitySettlementBusinessDays: scenario.equitySettlementBusinessDays,
          cryptoAccessDays: 0,
          fixedFeeCents: 0,
        },
      }),
    );
    expect(rejected.candidates.every((candidate) => candidate.feasible === false)).toBe(true);
    expect(rejected.candidates[0]?.hardConstraintViolations).toContain("SETTLEMENT_AFTER_DEADLINE");
    expect(rejected.candidates[0]?.legs[0]?.settleOn).toBe(scenario.laterDeadline);
    expect(rejected.candidates[0]?.estimatedNetProceedsCents).toBeGreaterThanOrEqual(
      scenario.netCashNeedCents,
    );

    const accepted = rankLiquidationCandidates(
      input({
        holdings,
        netCashNeedCents: scenario.netCashNeedCents,
        asOfDate: scenario.asOfDate,
        cashNeededOn: scenario.laterDeadline,
      }),
    );
    expect(feasible(accepted)?.legs[0]?.settleOn).toBe("2026-10-26");
  });

  it("P17 annualizes equity with sqrt(252) and crypto with sqrt(365)", () => {
    const scenario = fixtures.cases.P17;
    const series = closes(scenario.closeCount, scenario.startCloseCents);
    const dates: string[] = [];
    const start = new Date(Date.UTC(2026, 0, 1));
    for (let index = 0; index < scenario.closeCount; index += 1) {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + index);
      dates.push(day.toISOString().slice(0, 10));
    }
    const equity = annualizedVolatilityFromCloses(series, "stock");
    const crypto = annualizedVolatilityFromCloses(series, "crypto");
    expect(equity).not.toBeNull();
    expect(crypto).not.toBeNull();
    expect((equity ?? 0) / (crypto ?? 1)).toBeCloseTo(Math.sqrt(252 / 365), 6);

    const holdings = [
      toHolding({
        id: "eq",
        symbol: "EQ",
        assetKind: "stock",
        units: "10",
        unitPriceCents: 10000,
        basisCents: 100000,
        acquiredOn: "2020-01-15",
      }),
      toHolding({
        id: "coin",
        symbol: "BTC",
        assetKind: "crypto",
        units: "1",
        unitPriceCents: 10000,
        basisCents: 10000,
        acquiredOn: "2020-01-15",
        accountId: "crypto",
      }),
    ];
    const ranking = rankLiquidationCandidates(
      input({
        holdings,
        netCashNeedCents: scenario.netCashNeedCents,
        marketObservations: [
          observation("US_EQUITY:EQ", "stock", 10000, series, dates),
          observation("CRYPTO:BTC/USD", "crypto", 10000, series, dates),
        ],
      }),
    );
    expect(ranking.holdings.find((row) => row.symbol === "EQ")?.volatilityFactor).toBe(252);
    expect(ranking.holdings.find((row) => row.symbol === "BTC")?.volatilityFactor).toBe(365);
    expect(ranking.candidates[0]?.annualizedVolatilityBefore).toBeNull();
    expect(ranking.warnings.join(" ")).toContain("mixed");
    expect(ranking.candidates[0]?.scoreExplanation.join(" ")).toContain("sqrt(252)");
  });

  it("P18 does not credit a tax benefit while loss offset is off", () => {
    const scenario = fixtures.cases.P18;
    const gain = toHolding({
      id: "gain-lot",
      symbol: "GAINL",
      assetKind: "stock",
      units: scenario.units,
      unitPriceCents: scenario.unitPriceCents,
      basisCents: scenario.gainBasisCents,
      acquiredOn: "2020-01-15",
      lotId: "gain-lot",
    });
    const loss = toHolding({
      id: "loss-lot",
      symbol: "LOSSL",
      assetKind: "stock",
      units: scenario.units,
      unitPriceCents: scenario.unitPriceCents,
      basisCents: scenario.lossBasisCents,
      acquiredOn: "2020-01-15",
      lotId: "loss-lot",
    });
    const lossOnly = rankLiquidationCandidates(
      input({
        holdings: [loss],
        netCashNeedCents: 50_000,
      }),
    );
    const lossLeg = feasible(lossOnly)?.legs[0];
    expect(lossLeg?.estimatedRealizedGainCents).toBeLessThan(0);
    expect(lossLeg?.estimatedImmediateTaxCashCents).toBe(0);
    expect(lossLeg?.estimatedNetProceedsCents).toBe(
      (lossLeg?.estimatedGrossCents ?? 0) - (lossLeg?.estimatedFeesAndSlippageCents ?? 0),
    );

    const offsetOff = rankLiquidationCandidates(
      input({
        holdings: [gain, loss],
        netCashNeedCents: scenario.netCashNeedCents,
        taxAssumptions: {
          federalLongTermRate: 0.15,
          federalShortTermRate: 0.22,
          stateRate: 0,
          lossOffsetAssumed: false,
        },
      }),
    );
    const offsetOn = rankLiquidationCandidates(
      input({
        holdings: [gain, loss],
        netCashNeedCents: scenario.netCashNeedCents,
        taxAssumptions: {
          federalLongTermRate: 0.15,
          federalShortTermRate: 0.22,
          stateRate: 0,
          lossOffsetAssumed: true,
        },
      }),
    );
    const off = feasible(offsetOff);
    const on = feasible(offsetOn);
    expect(off).toBeDefined();
    expect(on).toBeDefined();
    const offLoss = off?.legs.find((leg) => leg.lotId === "loss-lot");
    expect(offLoss?.estimatedImmediateTaxCashCents).toBe(0);
    expect(off?.scoreComponents.immediateCashCostCents).toBeGreaterThan(
      on?.scoreComponents.immediateCashCostCents ?? Number.POSITIVE_INFINITY,
    );
    expect(on?.scoreComponents.immediateCashCostCents).toBeGreaterThanOrEqual(0);
  });

  it("keeps the search deterministic, capped, and inside unencumbered units", () => {
    const scenario = fixtures.cases.P11;
    const holdings = scenario.holdings.map(toHolding);
    const policies = [
      policy({
        id: "pol-gain",
        holdingId: "gain",
        instrumentKey: "US_EQUITY:GAIN",
        instrumentKind: "stock",
        rule: "never_sell",
      }),
    ];
    const first = rankLiquidationCandidates(
      input({
        holdings,
        netCashNeedCents: scenario.netCashNeedCents,
        policies,
      }),
    );
    const second = rankLiquidationCandidates(
      input({
        holdings,
        netCashNeedCents: scenario.netCashNeedCents,
        policies,
      }),
    );
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.excluded.map((row) => row.reasonCode)).toContain("POLICY_ASSET_PROTECTED");
    expect(
      first.candidates.every((candidate) => candidate.legs.every((leg) => leg.symbol !== "GAIN")),
    ).toBe(true);
    expect(first.candidates.length).toBeLessThanOrEqual(MAX_LIQUIDATION_CANDIDATES);
    for (const candidate of first.candidates) {
      expect(Number.isSafeInteger(candidate.fundingShortfallCents)).toBe(true);
      for (const leg of candidate.legs) {
        expect(Number.isSafeInteger(leg.estimatedGrossCents)).toBe(true);
        expect(Number.isSafeInteger(leg.estimatedFeesAndSlippageCents)).toBe(true);
        const owned = parseQuantity("100");
        expect(parseQuantity(leg.unitsToSell) <= owned).toBe(true);
      }
    }

    const many = Array.from({ length: 30 }, (_, index) =>
      toHolding({
        id: `h${index.toString().padStart(2, "0")}`,
        symbol: `S${index.toString().padStart(2, "0")}`,
        assetKind: "stock",
        units: "10",
        unitPriceCents: 10000,
        basisCents: 100000,
        acquiredOn: "2020-01-15",
        lotId: `lot-${index.toString().padStart(2, "0")}`,
      }),
    );
    const capped = rankLiquidationCandidates(input({ holdings: many, netCashNeedCents: 50_000 }));
    expect(capped.candidates.length).toBeLessThanOrEqual(MAX_LIQUIDATION_CANDIDATES);
    expect(capped.candidates.length).toBe(MAX_LIQUIDATION_CANDIDATES);
  });

  it("uses merged caps and still checks the chosen legs", () => {
    expect([...ASSET_RULE_PRECEDENCE]).toEqual([
      "never_sell",
      "min_units_held",
      "approval_required",
      "avoid_selling",
    ]);
    const floor = toHolding({
      id: "floor",
      symbol: "FLOOR",
      assetKind: "stock",
      units: "100",
      unitPriceCents: 10000,
      basisCents: 1_000_000,
      acquiredOn: "2020-01-15",
    });
    const capped = rankLiquidationCandidates(
      input({
        holdings: [floor],
        netCashNeedCents: 200_000,
        policies: [
          policy({
            id: "pol-floor",
            holdingId: "floor",
            instrumentKey: "US_EQUITY:FLOOR",
            instrumentKind: "stock",
            rule: "min_units_held",
            minUnitsHeld: "90",
          }),
        ],
      }),
    );
    expect(capped.candidates.length).toBeGreaterThan(0);
    for (const candidate of capped.candidates) {
      const sold = candidate.legs.reduce((sum, leg) => sum + parseQuantity(leg.unitsToSell), 0n);
      expect(sold <= parseQuantity("10")).toBe(true);
    }

    const free = toHolding({
      id: "free",
      symbol: "FREE",
      assetKind: "stock",
      units: "20",
      unitPriceCents: 10000,
      basisCents: 200_000,
      acquiredOn: "2020-01-15",
    });
    const shy = toHolding({
      id: "shy",
      symbol: "SHY",
      assetKind: "stock",
      units: "20",
      unitPriceCents: 10000,
      basisCents: 200_000,
      acquiredOn: "2020-01-15",
      accountId: "other",
    });
    const preferred = rankLiquidationCandidates(
      input({
        holdings: [free, shy],
        netCashNeedCents: 50_000,
        policies: [
          policy({
            id: "pol-shy",
            holdingId: "shy",
            instrumentKey: "US_EQUITY:SHY",
            instrumentKind: "stock",
            rule: "avoid_selling",
          }),
        ],
      }),
    );
    expect(feasible(preferred)?.legs[0]?.symbol).toBe("FREE");
    expect(
      preferred.candidates.some((candidate) =>
        candidate.softPolicyWarnings.includes("POLICY_AVOID_SELLING"),
      ),
    ).toBe(true);

    const open = getEffectiveAssetRestrictions({ holdings: [floor] }, []);
    const refused = rankLiquidationCandidates(
      input({
        holdings: [floor],
        netCashNeedCents: 50_000,
        restrictions: open,
        policies: [
          policy({
            id: "pol-floor-block",
            holdingId: "floor",
            instrumentKey: "US_EQUITY:FLOOR",
            instrumentKind: "stock",
            rule: "never_sell",
          }),
        ],
      }),
    );
    expect(refused.candidates[0]?.hardConstraintViolations).toContain("POLICY_ASSET_PROTECTED");
    expect(refused.candidates.every((candidate) => candidate.feasible === false)).toBe(true);
  });

  it("publishes HHI on positive marks only", () => {
    const index = herfindahlIndex([
      { instrumentKey: "US_EQUITY:A", markCents: 50 },
      { instrumentKey: "US_EQUITY:B", markCents: 50 },
      { instrumentKey: "US_EQUITY:C", markCents: 0 },
    ]);
    expect(index.hhi).toBe(0.5);
    expect(index.excludedKeys).toEqual(["US_EQUITY:C"]);
  });
});
