import { describe, expect, it } from "vitest";
import { annualRate, cents } from "@/lib/contracts";
import { jordanPersona } from "@/lib/demo";
import {
  FinanceError,
  estimatePropertyValue,
  planSpecificLotSale,
  quoteExistingDraw,
} from "@/lib/finance";

describe("lots, lines, and property", () => {
  it("returns the whole basis on a full sale and refuses to clamp an oversized sale", () => {
    const lot = jordanPersona.holdings[0]?.lots[0];
    expect(lot).toBeDefined();
    const full = planSpecificLotSale(lot!, lot!.quantity, cents(70_000));
    expect(full.basisAllocatedCents).toBe(lot!.remainingCostBasisCents);
    expect(full.proceedsCents).toBe(7_000_000);
    expect(() => planSpecificLotSale(lot!, "101", cents(70_000))).toThrow(FinanceError);
  });

  it("refuses a draw above the available line", () => {
    const line = jordanPersona.accounts.find((account) => account.id === "jordan-sbloc");
    expect(line).toBeDefined();
    expect(() =>
      quoteExistingDraw(line!, cents(6_000_001), annualRate(0.095), 180, 0.25, [
        { accountId: "jordan-brokerage", marketValueCents: 14_500_000 },
      ]),
    ).toThrow(/over_limit|exceeds available/);
    const quote = quoteExistingDraw(line!, cents(3_800_000), annualRate(0.095), 180, 0.25, [
      { accountId: "jordan-brokerage", marketValueCents: 14_500_000 },
    ]);
    expect(quote.stressedCollateralOk).toBe(true);
    expect(quote.interestCents).toBe(178_027);
    expect(quote.stressedCapacityCents).toBeGreaterThanOrEqual(3_800_000);
  });

  it("does not turn a missing scenario estimate into the purchase price", () => {
    const home = jordanPersona.properties[0];
    expect(home).toBeDefined();
    const blank = estimatePropertyValue({ ...home!, estimatedValueCents: undefined });
    expect(blank.estimatedValueCents).toBeNull();
    expect(blank.caution).toContain("not substituted");
  });
});
