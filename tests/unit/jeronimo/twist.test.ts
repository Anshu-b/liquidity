import { describe, expect, it } from "vitest";
import { describeTwist } from "@/components/jeronimo/twist/compare";
import {
  cardThenSellFixture,
  debitFixture,
  marketDropFixture,
  nvdaUnlockedFixture,
} from "@/tests/unit/jeronimo/fixtures";

function text(previous: typeof cardThenSellFixture, next: typeof cardThenSellFixture): string {
  return describeTwist(previous, next).sentences.join(" ");
}

describe("twist comparison", () => {
  it("treats the unlocked NVIDIA sale as a lower cost and a different lot", () => {
    const summary = describeTwist(cardThenSellFixture, nvdaUnlockedFixture);
    expect(summary.direction).toBe("fell");
    expect(summary.deltaCents).toBe(5 - 5_915);
    expect(summary.emphasis).toBe("needs-approval");
    const body = summary.sentences.join(" ");
    expect(body).toContain("Cost fell from $59.15 to $0.05.");
    expect(body).toContain("No longer sold: US_EQUITY:ORCH.");
    expect(body).toContain("Now sold: US_EQUITY:NVDA.");
    expect(body).toContain("NVDA is no longer locked.");
    expect(body).toContain("needs approval");
    expect(body.toLowerCase()).not.toContain("worse");
    expect(body.toLowerCase()).not.toContain("more expensive");
    expect(body.toLowerCase()).not.toContain("funded");
  });

  it("does not stage the market-drop tax decrease as a worse outcome", () => {
    const summary = describeTwist(cardThenSellFixture, marketDropFixture);
    expect(summary.direction).toBe("fell");
    expect(summary.nextTotalCents).toBe(1_899);
    expect(summary.deltaCents).toBe(1_899 - 5_915);
    const body = summary.sentences.join(" ");
    expect(body).toContain("Cost fell from $59.15 to $18.99.");
    expect(body.toLowerCase()).not.toContain("worse");
    expect(body.toLowerCase()).not.toContain("more expensive");
  });

  it("does not turn debit into a successful cost change", () => {
    const summary = describeTwist(cardThenSellFixture, debitFixture);
    expect(summary.emphasis).toBe("none");
    expect(summary.direction).toBe("unavailable");
    expect(summary.deltaCents).toBeNull();
    const body = text(cardThenSellFixture, debitFixture);
    expect(body).toContain("No feasible funding strategy under these constraints.");
    expect(body).toContain("The next cost was not published.");
    expect(body).toContain("Savings cannot settle before 2026-10-26.");
    expect(body.toLowerCase()).not.toContain("cost fell");
    expect(body.toLowerCase()).not.toContain("funded");
  });
});
