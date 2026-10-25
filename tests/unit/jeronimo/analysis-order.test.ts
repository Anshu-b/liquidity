import { describe, expect, it } from "vitest";
import { sequenceOrder } from "@/components/jeronimo/analysis/order";
import { revealSchedule } from "@/components/jeronimo/motion/tokens";
import {
  cardThenSellFixture,
  debitFixture,
  marketDropFixture,
} from "@/tests/unit/jeronimo/fixtures";

describe("analysis sequence order", () => {
  it("draws the recommended candidate last and leaves a null recommendation in published order", () => {
    const card = sequenceOrder(
      cardThenSellFixture.candidates,
      cardThenSellFixture.recommendedCandidateId,
    );
    expect(card.map((candidate) => candidate.id)).toEqual(["sell-nvda", "card-later"]);
    expect(card[0]?.feasible).toBe(false);
    expect(card[1]?.costs.totalCents).toBe(5_915);

    const debit = sequenceOrder(debitFixture.candidates, debitFixture.recommendedCandidateId);
    expect(debit.map((candidate) => candidate.id)).toEqual(["debit-now"]);
    expect(debitFixture.timeline.withPlan).toHaveLength(0);

    const stress = sequenceOrder(
      marketDropFixture.candidates,
      marketDropFixture.recommendedCandidateId,
    );
    expect(stress[0]?.costs.totalCents).toBe(1_899);
    expect(stress[0]?.costs.totalCents).toBeLessThan(5_915);
  });

  it("keeps the stagger for this list under 1.5 seconds", () => {
    const count = cardThenSellFixture.candidates.length;
    expect(revealSchedule(count).totalMs).toBeLessThan(1500);
    expect(sequenceOrder([], null)).toEqual([]);
  });
});
