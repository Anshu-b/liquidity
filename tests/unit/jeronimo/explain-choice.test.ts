/**
 * Explain-stage copy against the real Jeronimo analysis.
 * Dollar strings have to match `formatCents` of the engine's cents.
 */
import { describe, expect, it } from "vitest";
import { formatCents, formatDisplayCents } from "@/components/jeronimo/motion/format";
import { explainChoice, visibleCopy } from "@/components/jeronimo/explain/model";
import { candidateTitle } from "@/components/jeronimo/state/plainCopy";
import { parseRecommendation } from "@/components/jeronimo/state/model";
import { jeronimoNvdaPolicy, jeronimoPersona, jeronimoPurchase } from "@/lib/demo/jeronimo/fixture";
import { analyzeFunding } from "@/lib/finance";
import type { ScenarioSnapshot } from "@/lib/finance";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { feasibleAnalysis } from "@/tests/support/fundingAnalysisSample";
import { cardThenSellFixture } from "@/tests/unit/jeronimo/fixtures";

const RAW = /POLICY_[A-Z0-9_]+|US_EQUITY:|US_BOND:|CRYPTO:|\bnever_sell\b|\d[\d,]*\s+cents\b/;

function snapshot(): ScenarioSnapshot {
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
    assetPolicies: [jeronimoNvdaPolicy],
    properties: jeronimoPersona.properties,
    hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
  };
}

function card(protectedSymbols?: string[]) {
  return analyzeFunding(
    snapshot(),
    jeronimoPersona.policy,
    jeronimoPurchase,
    protectedSymbols ? { protectedSymbols } : {},
    "card",
    "jeronimo-card",
  ).analysis;
}

function shortfallCents(analysis: FundingAnalysis): number | null {
  for (const candidate of analysis.candidates) {
    for (const reason of candidate.rejectionReasons) {
      const match = /short (\d+) cents/.exec(reason.text);
      if (!match?.[1]) continue;
      return Number(match[1]);
    }
  }
  return null;
}

describe("explainChoice on the Jeronimo card analysis", () => {
  const analysis = card();
  const model = explainChoice(analysis);
  const copy = visibleCopy(model);
  const chosen = analysis.candidates.find(
    (candidate) => candidate.id === analysis.recommendedCandidateId,
  );

  it("lists every published candidate and no one else", () => {
    expect(model.alternatives.map((row) => row.id)).toEqual([
      ...analysis.candidates
        .filter((candidate) => candidate.id === analysis.recommendedCandidateId)
        .map((candidate) => candidate.id),
      ...analysis.candidates
        .filter(
          (candidate) => candidate.feasible && candidate.id !== analysis.recommendedCandidateId,
        )
        .map((candidate) => candidate.id),
      ...analysis.candidates
        .filter((candidate) => !candidate.feasible)
        .map((candidate) => candidate.id),
    ]);
    expect(model.alternatives).toHaveLength(analysis.candidates.length);
  });

  it("uses the engine totals, in dollars, for the verdict and the rows", () => {
    expect(chosen?.costs.totalCents).not.toBeNull();
    const cost = chosen?.costs.totalCents ?? 0;
    const next = analysis.candidates
      .filter((candidate) => candidate.feasible && candidate.id !== chosen?.id)
      .map((candidate) => candidate.costs.totalCents)
      .filter((amount) => amount !== null)
      .sort((left, right) => left - right)[0];
    expect(next).toBeGreaterThan(cost);
    expect(model.verdict).toContain(formatCents(cost));
    expect(model.verdict).toContain(formatCents((next ?? 0) - cost));
    expect(model.verdict.endsWith(".")).toBe(true);
    expect(model.verdict).toContain("BJ's Restaurant & Brewhouse");
    expect(visibleCopy(model)).toContain("BJ's Restaurant & Brewhouse");
    expect(visibleCopy(model)).not.toMatch(/Wholesale/);
    expect(visibleCopy(model)).not.toMatch(/party supplies/i);
    const winner = model.alternatives.find((row) => row.status === "chosen");
    expect(winner?.costLabel).toBe(formatCents(cost));
    expect(winner?.name).toBe("Sell DROP (stock) + ORCH (ETF)");
    expect(winner?.name).toBe(chosen ? candidateTitle(chosen) : "");
    const costlier = model.alternatives.find((row) => row.status === "costlier");
    expect(costlier?.name).toBe("Sell PEAK (stock)");
    const view = parseRecommendation(analysis, "req-explain");
    expect(view?.candidates.map((row) => row.label)).toEqual(
      expect.arrayContaining(["Sell DROP (stock) + ORCH (ETF)", "Sell PEAK (stock)"]),
    );
    for (const row of view?.candidates ?? []) {
      const source = analysis.candidates.find((candidate) => candidate.id === row.id);
      expect(source).toBeTruthy();
      if (source) expect(row.label).toBe(candidateTitle(source));
    }
    expect(costlier?.reason).toBe(
      `Costs ${formatCents((costlier?.costCents ?? 0) - cost)} more than the plan we chose.`,
    );
  });

  it("turns the reserve-gap sentence into dollars and hides raw codes", () => {
    const gap = shortfallCents(analysis);
    expect(gap).not.toBeNull();
    const rejected = model.alternatives.find((row) => row.status === "rejected");
    expect(rejected?.costLabel).toBe("No complete plan");
    for (const row of model.alternatives) {
      const source = analysis.candidates.find((candidate) => candidate.id === row.id);
      expect(source).toBeTruthy();
      if (source) expect(row.name).toBe(candidateTitle(source));
    }
    expect(rejected?.reason).toBe(
      `Leaves you ${formatDisplayCents(gap ?? 0)} short of your safety cushion.`,
    );
    expect(rejected?.reason).not.toMatch(/\$[\d,]+\.00\b/);
    const priced = model.steps.find((step) => step.id === "priced");
    const accounts = model.steps.find((step) => step.id === "accounts");
    const balanceLines = [
      priced?.summary ?? "",
      ...(priced?.details ?? []),
      ...(accounts?.details ?? []),
    ];
    for (const line of balanceLines) {
      if (/reserve|short of|holds |available|valued at/.test(line)) {
        expect(line, line).not.toMatch(/\$[\d,]+\.00\b/);
      }
    }
    expect(priced?.summary).toContain(
      `Checked the ${formatDisplayCents(analysis.timeline.checkingFloorCents)} checking reserve.`,
    );
    expect(copy).toContain(formatCents(chosen?.costs.totalCents ?? 0));
    expect(
      analysis.candidates.some((candidate) =>
        candidate.portfolioImpact.notes.some((note) => note.includes("POLICY_")),
      ),
    ).toBe(true);
    expect(copy).not.toMatch(RAW);
    expect(copy).not.toContain(String(gap));
    expect(copy).toContain("NVIDIA");
    expect(model.steps.length).toBeGreaterThanOrEqual(4);
    expect(model.steps.length).toBeLessThanOrEqual(5);
    expect(model.steps.find((step) => step.id === "candidates")?.summary).toBe(
      `Built ${analysis.candidates.length} ways to pay for the group dinner at BJ's.`,
    );
    expect(model.verdict).toContain("the $2,400 group dinner at BJ's Restaurant & Brewhouse");
    expect(model.steps.find((step) => step.id === "protected")?.summary).toBe(
      "Checked NVIDIA (stock). It stays unsold.",
    );
  });

  it("charts only the plans whose modeled costs differ", () => {
    expect(model.chart).not.toBeNull();
    expect(model.chart?.title).toBe("Modeled cost of each complete plan");
    expect(model.chart?.yAxis).toBe("Plan");
    expect(model.chart?.xAxis).toContain("Modeled cost");
    expect(model.chart?.bars.length).toBeGreaterThanOrEqual(2);
    const shares = model.chart?.bars.map((bar) => bar.share) ?? [];
    expect(new Set(shares).size).toBe(shares.length);
    expect(model.chart?.omittedCount).toBeGreaterThan(0);
  });

  it("puts a kind label on every ticker Explain renders", () => {
    const labeled = /\b(?:NVIDIA|DROP|ORCH|PEAK|NVDA) \((?:stock|ETF|bond|crypto)\)/g;
    const bare = copy.replace(labeled, "");
    expect(bare).not.toMatch(/\b(?:NVIDIA|DROP|ORCH|PEAK|NVDA)\b/);
    expect(copy).toContain("NVIDIA (stock)");
    expect(copy).toContain("DROP (stock)");
    expect(copy).toContain("ORCH (ETF)");
    expect(copy).toContain("PEAK (stock)");
  });
});

describe("explainChoice when protection is off or the plan cannot pay", () => {
  it("names NVIDIA from the sale and does not say it was protected", () => {
    const analysis = card([]);
    const model = explainChoice(analysis);
    const copy = visibleCopy(model);
    const winner = model.alternatives.find((row) => row.status === "chosen");
    expect(winner?.name).toContain("NVIDIA");
    expect(model.verdict).toContain(formatCents(winner?.costCents ?? 0));
    expect(copy).not.toMatch(/which you protected|POLICY_|US_EQUITY:/);
    expect(model.steps.some((step) => step.id === "protected")).toBe(false);
  });

  it("keeps a debit failure in dollars or plain settlement language", () => {
    const analysis = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      {},
      "debit",
    ).analysis;
    const model = explainChoice(analysis);
    expect(model.alternatives.some((row) => row.status === "chosen")).toBe(false);
    expect(model.verdict.startsWith("None of the")).toBe(true);
    expect(visibleCopy(model)).not.toMatch(RAW);
    expect(model.chart).toBeNull();
  });
});

describe("explainChoice on screen fixtures", () => {
  it("says a locked NVIDIA sale was protected, without the instrument key", () => {
    const model = explainChoice(cardThenSellFixture);
    const rejected = model.alternatives.find((row) => row.status === "rejected");
    expect(rejected?.reason).toBe("Sells NVIDIA (stock), which you protected.");
    expect(visibleCopy(model)).not.toMatch(RAW);
    expect(model.alternatives).toHaveLength(cardThenSellFixture.candidates.length);
  });

  it("drops the chart when every published total is the same", () => {
    const base = feasibleAnalysis();
    const first = base.candidates[0];
    if (!first) throw new Error("fixture candidate missing");
    const analysis: FundingAnalysis = {
      ...base,
      candidates: [
        first,
        {
          ...first,
          id: "same-cost",
          costs: { ...first.costs },
        },
      ],
    };
    const model = explainChoice(analysis);
    expect(model.chart).toBeNull();
    expect(model.alternatives).toHaveLength(2);
  });
});
