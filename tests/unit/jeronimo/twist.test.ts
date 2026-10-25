import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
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
    expect(body).toContain(
      "The tax is zero because a loss reduces the gain, and a loss does not create a refund.",
    );
    expect(body).toContain("The $0.05 that remains is forgone savings yield.");
    expect(body).not.toContain("sells at a loss");
    expect(body).toContain("No longer sold: ORCH.");
    expect(body).toContain("Now sold: NVIDIA.");
    expect(body).toContain("NVIDIA is no longer locked.");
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

  it("quotes the engine when selling NVIDIA drops the published cost from $59.15 to $0.05", () => {
    const locked = runJeronimoShellAnalysis(
      { protectNvda: true, requestId: "66666666-6666-4666-8666-666666666666" },
      "req_twist",
    ).analysis;
    const unlocked = runJeronimoShellAnalysis(
      { protectNvda: false, requestId: "77777777-7777-4777-8777-777777777777" },
      "req_twist",
    ).analysis;
    const before = locked.candidates.find(
      (candidate) => candidate.id === locked.recommendedCandidateId,
    );
    const after = unlocked.candidates.find(
      (candidate) => candidate.id === unlocked.recommendedCandidateId,
    );
    expect(before?.costs.totalCents).toBe(5_915);
    expect(before?.costs.combinedTaxCents).toBe(5_910);
    expect(after?.costs.totalCents).toBe(5);
    expect(after?.costs.combinedTaxCents).toBe(0);
    expect(after?.costs.forgoneYieldCents).toBe(5);
    expect(after?.portfolioImpact.notes.join(" ")).toMatch(/loss reduces gain/i);
    const body = describeTwist(locked, unlocked).sentences.join(" ");
    expect(body).toContain("Cost fell from $59.15 to $0.05.");
    expect(body).toContain(
      "The tax is zero because a loss reduces the gain, and a loss does not create a refund. The $0.05 that remains is forgone savings yield.",
    );
    expect(body).not.toContain("sells at a loss");
  });

  it("does not turn debit into a successful cost change", () => {
    const summary = describeTwist(cardThenSellFixture, debitFixture);
    expect(summary.emphasis).toBe("none");
    expect(summary.direction).toBe("unavailable");
    expect(summary.deltaCents).toBeNull();
    const body = text(cardThenSellFixture, debitFixture);
    expect(body).toContain("No feasible funding strategy under these constraints.");
    expect(body).toContain("The next cost was not published.");
    expect(body).toContain("Savings cannot settle before Oct 26.");
    expect(body.toLowerCase()).not.toContain("cost fell");
    expect(body.toLowerCase()).not.toContain("funded");
  });
});
