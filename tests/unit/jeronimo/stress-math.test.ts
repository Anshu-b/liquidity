/**
 * @module
 * Jeronimo stress-test audit.
 *
 * NVIDIA is a long-term gain. DROP is a long-term loss. The numbers below are
 * the engine's, in integer cents. This file does not resize a sale.
 */
import { describe, expect, it } from "vitest";
import type { ProposedChange } from "@/lib/contracts";
import { jeronimoNvdaPolicy, jeronimoPersona, jeronimoPurchase } from "@/lib/demo/jeronimo/fixture";
import {
  DEFAULT_COST_ASSUMPTIONS,
  applyRatio,
  describeSaleMath,
  isLongTermHolding,
  optimizeFunding,
  summarizeFundingPlanSales,
  analyzeFunding,
  type ScenarioSnapshot,
} from "@/lib/finance";
import { scenarioOptimizeInputs } from "@/lib/finance/scenarioImpact";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import type { IllustrativeTaxSummary } from "@/lib/finance";
import { formatDisplayCents } from "@/components/jeronimo/motion/format";
import { jeronimoCardFacts } from "@/components/jeronimo/state/cardFacts";
import { stressTurnsOffNvdaProtection } from "@/components/jeronimo/state/model";
import { netWorthReport } from "@/components/jeronimo/state/netWorth";
import { displaySaleMath, finalStrategy } from "@/components/jeronimo/state/strategy";

function snapshot(protectNvda: boolean): ScenarioSnapshot {
  return {
    snapshotVersion: 1,
    asOfDate: jeronimoPersona.asOfDate,
    horizonDays: 60,
    previewHorizonDays: 60,
    accounts: jeronimoPersona.accounts,
    obligations: jeronimoPersona.obligations,
    inflows: jeronimoPersona.inflows,
    transactions: jeronimoPersona.transactions,
    holdings: jeronimoPersona.holdings,
    assetPolicies: protectNvda ? [jeronimoNvdaPolicy] : [],
    properties: jeronimoPersona.properties,
    hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
  };
}

function analysis(protectNvda: boolean): FundingAnalysis {
  return analyzeFunding(
    snapshot(true),
    jeronimoPersona.policy,
    jeronimoPurchase,
    protectNvda ? {} : { protectedSymbols: [] },
    "card",
    "jeronimo-card",
  ).analysis;
}

/** The ranked plan, priced the same way `estimateCashCost` priced its tax. */
function pricedWinner(protectNvda: boolean): IllustrativeTaxSummary {
  const books = snapshot(protectNvda);
  const change: ProposedChange = {
    type: "purchase",
    paymentMethod: "credit_card",
    purchase: jeronimoPurchase,
    cardAccountId: "jeronimo-card",
  };
  const inputs = scenarioOptimizeInputs(books, [change], jeronimoPersona.policy, books.asOfDate);
  const decision = optimizeFunding(inputs.hypothetical);
  const summary = summarizeFundingPlanSales(normalizeSnapshot(inputs.hypothetical), decision.plan);
  expect(summary).not.toBeNull();
  expect(summary?.estimatedTaxCents).toBe(decision.plan.costBreakdown.capital_gains_tax);
  for (const plan of decision.candidates) {
    const sells = plan.actions.some(
      (action) => action.kind === "sell_security" || action.kind === "sell_crypto",
    );
    const candidate = summarizeFundingPlanSales(normalizeSnapshot(inputs.hypothetical), plan);
    if (!sells) {
      expect(candidate).toBeNull();
      continue;
    }
    expect(candidate?.estimatedTaxCents).toBe(plan.costBreakdown.capital_gains_tax ?? 0);
  }
  return summary!;
}

function gainBySymbol(summary: IllustrativeTaxSummary): Map<string, number> {
  const rows = new Map<string, number>();
  for (const lot of summary.lots) {
    expect(lot.realizedGainCents).not.toBeNull();
    rows.set(lot.symbol, (rows.get(lot.symbol) ?? 0) + (lot.realizedGainCents ?? 0));
  }
  return rows;
}

function proceeds(summary: IllustrativeTaxSummary, symbol: string): number {
  return summary.lots
    .filter((lot) => lot.symbol === symbol)
    .reduce((sum, lot) => sum + lot.grossProceedsCents, 0);
}

function soldFromFlows(report: FundingAnalysis, symbol: string): number {
  const node = report.nodes.find((item) => item.label === symbol);
  const candidate = report.candidates.find((item) => item.id === report.recommendedCandidateId);
  expect(node).toBeTruthy();
  expect(candidate).toBeTruthy();
  return (candidate?.flows ?? [])
    .filter((flow) => flow.fromNode === node?.id && flow.amountCents > 0)
    .reduce((sum, flow) => sum + flow.amountCents, 0);
}

function unrealized(symbol: string): {
  marketCents: number;
  gainCents: number;
  acquiredOn: (typeof jeronimoPersona.holdings)[number]["lots"][number]["acquiredOn"];
} {
  const holding = jeronimoPersona.holdings.find((item) => item.symbol === symbol);
  const lot = holding?.lots[0];
  if (!holding || !lot) throw new Error(`Missing ${symbol} lot`);
  const quantity = Number(lot.quantity);
  if (!Number.isInteger(quantity)) throw new Error(`${symbol} quantity is not a whole number`);
  const marketCents = quantity * holding.unitPriceCents;
  return {
    marketCents,
    gainCents: marketCents - lot.remainingCostBasisCents,
    acquiredOn: lot.acquiredOn,
  };
}

describe("Jeronimo lots before any sale", () => {
  it("holds NVIDIA at a gain and DROP at a loss", () => {
    const nvidia = unrealized("NVDA");
    const drop = unrealized("DROP");
    const orch = unrealized("ORCH");
    expect(nvidia.marketCents).toBe(700_000);
    expect(nvidia.gainCents).toBe(70_000);
    expect(drop.marketCents).toBe(40_000);
    expect(drop.gainCents).toBe(-16_000);
    expect(orch.gainCents).toBe(184_000);
    expect(isLongTermHolding(nvidia.acquiredOn, jeronimoPersona.asOfDate)).toBe(true);
    expect(isLongTermHolding(drop.acquiredOn, jeronimoPersona.asOfDate)).toBe(true);
    expect(isLongTermHolding(unrealized("PEAK").acquiredOn, jeronimoPersona.asOfDate)).toBe(false);
  });
});

describe("protected card plan", () => {
  const report = analysis(true);
  const summary = pricedWinner(true);
  const gains = gainBySymbol(summary);

  it("sells DROP at a loss and ORCH at a gain, and the tax matches the plan", () => {
    expect(gains.get("DROP")).toBe(-16_001);
    expect(gains.get("ORCH")).toBe(55_400);
    expect(gains.has("NVDA")).toBe(false);
    const net = (gains.get("DROP") ?? 0) + (gains.get("ORCH") ?? 0);
    expect(net).toBe(39_399);
    expect(summary.longTermGainCents).toBe(39_399);
    expect(summary.shortTermGainCents).toBe(0);
    expect(applyRatio(net, DEFAULT_COST_ASSUMPTIONS.longTermCapitalGainsRate)).toBe(5_910);
    expect(summary.estimatedTaxCents).toBe(5_910);
    expect(proceeds(summary, "DROP")).toBe(39_999);
    expect(proceeds(summary, "ORCH")).toBe(138_501);
    const candidate = report.candidates.find((item) => item.id === report.recommendedCandidateId);
    expect(candidate?.costs.combinedTaxCents).toBe(5_910);
    expect(candidate?.costs.longTermTaxCents).toBe(5_910);
    expect(candidate?.costs.forgoneYieldCents).toBe(5);
    expect(candidate?.costs.totalCents).toBe(5_915);
    expect(candidate?.portfolioImpact.soldInstrumentKeys).not.toContain("US_EQUITY:NVDA");
    const math = describeSaleMath(summary);
    expect(math).toBe(
      "Sale math: DROP loss $160.01, ORCH gain $554.00, net gain $393.99, taxable gain $393.99, so tax $59.10.",
    );
    expect(candidate?.portfolioImpact.notes).toContain(math);
    expect(displaySaleMath(candidate?.portfolioImpact.notes ?? [])).toBe(
      "DROP loss $160.01, ORCH gain $554.00, net gain $393.99, taxable gain $393.99, so tax $59.10.",
    );
  });

  it("writes the strategy and the balance sheet from the published flows", () => {
    const candidate = report.candidates.find((item) => item.id === report.recommendedCandidateId);
    const strategy = finalStrategy(report);
    expect(strategy?.totalCostCents).toBe(candidate?.costs.totalCents);
    expect(strategy?.text).toContain("1) Put the $2,400 dinner on the card.");
    expect(soldFromFlows(report, "DROP")).toBe(39_999);
    expect(soldFromFlows(report, "ORCH")).toBe(138_501);
    expect(strategy?.text).toContain(
      `Sell ${formatDisplayCents(39_999)} of the ${formatDisplayCents(40_000)} DROP and ${formatDisplayCents(138_501)} of the ${formatDisplayCents(460_000)} ORCH by Nov 13.`,
    );
    expect(strategy?.text).toContain("3) Pay the $2,400 statement by Nov 18.");
    expect(strategy?.text).toContain(`Total cost ${formatDisplayCents(5_915)}.`);
    expect(strategy?.text).toBe(
      "Final strategy: 1) Put the $2,400 dinner on the card. 2) Sell $399.99 of the $400 DROP and $1,385.01 of the $4,600 ORCH by Nov 13. 3) Pay the $2,400 statement by Nov 18. Total cost $59.15.",
    );

    const card = jeronimoCardFacts("jeronimo-card");
    expect(card).toEqual({ limitCents: 500_000, owedCents: 90_000, issuedStatementCents: 38_000 });
    const worth = netWorthReport(report, {
      owedCents: card?.owedCents ?? 0,
      issuedStatementCents: card?.issuedStatementCents ?? 0,
    });
    expect(worth.before.assetsCents).toBe(1_955_000);
    expect(worth.before.liabilityCents).toBe(90_000);
    expect(worth.before.netCents).toBe(1_865_000);
    expect(worth.after?.assetsCents).toBe(1_701_500);
    expect(worth.after?.liabilityCents).toBe(52_000);
    expect(worth.after?.netCents).toBe(1_649_500);
    expect(worth.changeCents).toBe(240_000 + 90_000 + 5_500 - 120_000);
    expect(worth.before.netCents - (worth.after?.netCents ?? 0)).toBe(worth.changeCents);
    expect(worth.reconciled).toBe(true);
    expect(worth.modeledTaxCents).toBe(5_910);
    expect(worth.changeText).toContain("Modeled tax $59.10 is not subtracted here.");
    expect(worth.before.text).toContain("Net worth $18,650.");
    expect(worth.after?.text).toContain("Net worth $16,495.");
  });
});

describe("stress test with NVIDIA unlocked", () => {
  const report = analysis(false);
  const summary = pricedWinner(false);
  const gains = gainBySymbol(summary);

  it("turns protection off on purpose, then sells part of NVIDIA against the DROP loss", () => {
    expect(stressTurnsOffNvdaProtection("stress", true, true)).toBe(true);
    expect(stressTurnsOffNvdaProtection("stress", false, true)).toBe(false);
    expect(stressTurnsOffNvdaProtection("reveal", true, true)).toBe(false);
    expect(stressTurnsOffNvdaProtection("stress", true, false)).toBe(false);

    expect(gains.get("DROP")).toBe(-16_001);
    expect(gains.get("NVDA")).toBe(13_850);
    expect(gains.has("ORCH")).toBe(false);
    const net = (gains.get("DROP") ?? 0) + (gains.get("NVDA") ?? 0);
    expect(net).toBe(-2_151);
    expect(summary.longTermGainCents).toBe(-2_151);
    expect(summary.shortTermGainCents).toBe(0);
    expect(summary.estimatedTaxCents).toBe(0);
    expect(proceeds(summary, "NVDA")).toBe(138_501);
    expect(proceeds(summary, "NVDA")).toBeLessThan(700_000);
    const nvidiaLot = summary.lots.find((lot) => lot.symbol === "NVDA");
    expect(nvidiaLot?.quantitySold).not.toBe("35");
    expect(Number(nvidiaLot?.quantitySold)).toBeLessThan(35);

    const candidate = report.candidates.find((item) => item.id === report.recommendedCandidateId);
    expect(candidate?.portfolioImpact.soldInstrumentKeys).toContain("US_EQUITY:NVDA");
    expect(candidate?.portfolioImpact.protectedInstrumentKeys).not.toContain("US_EQUITY:NVDA");
    expect(candidate?.costs.combinedTaxCents).toBe(0);
    expect(candidate?.costs.forgoneYieldCents).toBe(5);
    expect(candidate?.costs.totalCents).toBe(5);
    expect(soldFromFlows(report, "NVDA")).toBe(138_501);
    expect(soldFromFlows(report, "DROP")).toBe(39_999);
    const math = describeSaleMath(summary);
    expect(math).toBe(
      "Sale math: DROP loss $160.01, NVDA gain $138.50, net gain -$21.51, taxable gain $0.00, so tax $0.00.",
    );
    expect(candidate?.portfolioImpact.notes).toContain(math);
    expect(displaySaleMath(candidate?.portfolioImpact.notes ?? [])).toBe(
      "DROP loss $160.01, NVIDIA gain $138.50, net gain -$21.51, taxable gain $0.00, so tax $0.00.",
    );
    expect(displaySaleMath(candidate?.portfolioImpact.notes ?? [])).not.toContain("NVDA");
  });

  it("keeps the same net worth when the same dollars come out of NVIDIA instead of ORCH", () => {
    const strategy = finalStrategy(report);
    expect(strategy?.totalCostCents).toBe(5);
    expect(strategy?.text).toBe(
      "Final strategy: 1) Put the $2,400 dinner on the card. 2) Sell $399.99 of the $400 DROP and $1,385.01 of the $7,000 NVIDIA by Nov 13. 3) Pay the $2,400 statement by Nov 18. Total cost $0.05.",
    );
    const card = jeronimoCardFacts("jeronimo-card");
    const worth = netWorthReport(report, {
      owedCents: card?.owedCents ?? 0,
      issuedStatementCents: card?.issuedStatementCents ?? 0,
    });
    const nvidia = worth.after?.assets.find((line) => line.label === "NVIDIA");
    const orch = worth.after?.assets.find((line) => line.label === "ORCH");
    expect(nvidia?.amountCents).toBe(700_000 - 138_501);
    expect(orch?.amountCents).toBe(460_000);
    expect(worth.after?.netCents).toBe(1_649_500);
    expect(worth.reconciled).toBe(true);
    expect(worth.changeCents).toBe(240_000 + 90_000 + 5_500 - 120_000);
    expect(worth.changeText).toContain("Modeled tax $0 is not subtracted here.");
  });
});
