import { describe, expect, it } from "vitest";
import { formatScenarioDate, publishedCostLines } from "@/components/jeronimo/motion/format";
import { motionSeconds, revealSchedule } from "@/components/jeronimo/motion/tokens";
import { allowsSuccessEmphasis, diagramTone } from "@/components/jeronimo/motion/truth";
import {
  cardThenSellFixture,
  debitFixture,
  marketDropFixture,
  nvdaUnlockedFixture,
} from "@/tests/unit/jeronimo/fixtures";

describe("jeronimo motion tokens", () => {
  it("snaps durations when motion is reduced", () => {
    expect(motionSeconds(true, 0.55)).toBe(0);
    expect(motionSeconds(false, 0.55)).toBe(0.55);
  });

  it("reveals real candidates in under 1.5 seconds", () => {
    const eight = revealSchedule(8);
    expect(eight.stepMs).toBeLessThanOrEqual(150);
    expect(eight.totalMs).toBeLessThan(1500);
    expect(eight.delaysMs).toHaveLength(8);
    expect(revealSchedule(20).totalMs).toBeLessThan(1500);
    expect(revealSchedule(0).delaysMs).toEqual([]);
  });

  it("formats a scenario date without shifting the day", () => {
    expect(formatScenarioDate("2026-10-24")).toBe("Oct 24");
    expect(formatScenarioDate("2026-12-18")).toBe("Dec 18");
    expect(formatScenarioDate("not-a-date")).toBe("not-a-date");
  });

  it("locks the validated Jeronimo costs and refuses a success state for debit", () => {
    const card = cardThenSellFixture.candidates[0];
    expect(cardThenSellFixture.status).toBe("needs_approval");
    expect(card?.costs.totalCents).toBe(5_915);
    expect(card?.costs.combinedTaxCents).toBe(5_910);
    expect(card?.costs.forgoneYieldCents).toBe(5);
    expect(publishedCostLines(card!.costs).map((line) => line.label)).toEqual([
      "Capital gains tax",
      "Forgone savings yield",
    ]);
    expect(diagramTone(cardThenSellFixture, card ?? null)).toBe("needs_approval");
    expect(allowsSuccessEmphasis(cardThenSellFixture, card ?? null)).toBe(false);

    expect(nvdaUnlockedFixture.candidates[0]?.costs.totalCents).toBe(5);
    expect(nvdaUnlockedFixture.candidates[0]?.portfolioImpact.soldInstrumentKeys).toContain(
      "US_EQUITY:NVDA",
    );
    expect(marketDropFixture.candidates[0]?.costs.totalCents).toBe(1_899);
    expect(marketDropFixture.candidates[0]?.costs.totalCents).toBeLessThan(5_915);

    expect(debitFixture.status).toBe("infeasible");
    expect(debitFixture.timeline.withPlan).toHaveLength(0);
    expect(debitFixture.recommendedCandidateId).toBeNull();
    expect(diagramTone(debitFixture, debitFixture.candidates[0] ?? null)).toBe("infeasible");
    expect(allowsSuccessEmphasis(debitFixture, debitFixture.candidates[0] ?? null)).toBe(false);
  });
});
