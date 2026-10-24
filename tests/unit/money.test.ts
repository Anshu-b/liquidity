import { describe, expect, it } from "vitest";
import { annualRate, cents } from "@/lib/contracts";
import { FinanceError, allocateCents, applyRatio, simpleInterestCents } from "@/lib/finance";

describe("cent rounding", () => {
  it("charges simple interest with actual/365 and half-away rounding", () => {
    const rate = annualRate(0.095);
    expect(simpleInterestCents(cents(4_000_000), rate, 180)).toBe(187_397);
    expect(simpleInterestCents(cents(3_500_000), rate, 180)).toBe(163_973);
    expect(simpleInterestCents(cents(3_800_000), rate, 180)).toBe(178_027);
    expect(simpleInterestCents(cents(1_750_000), rate, 180)).toBe(81_986);
  });

  it("rounds a half cent away from zero", () => {
    expect(applyRatio(1, 0.5)).toBe(1);
    expect(applyRatio(-1, 0.5)).toBe(-1);
  });

  it("allocates cents by largest remainder and preserves the total", () => {
    const parts = allocateCents(cents(100), [1, 1, 1]);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(100);
    expect(parts.every((part) => Number.isInteger(part))).toBe(true);
    const negative = allocateCents(cents(-100), [1, 1, 1]);
    expect(negative.reduce((sum, part) => sum + part, 0)).toBe(-100);
  });

  it("refuses to divide by zero", () => {
    expect(() => allocateCents(cents(10), [])).toThrow(FinanceError);
  });
});
