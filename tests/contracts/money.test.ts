/**
 * Contract tests for integer cents and decimal annual rates.
 */
import { describe, expect, it } from "vitest";
import {
  addCents,
  annualRate,
  annualRateSchema,
  cents,
  centsSchema,
  formatUsd,
  subtractCents,
} from "@/lib/contracts";

describe("cents", () => {
  it("brands safe integers and rejects floats", () => {
    expect(cents(151_900)).toBe(151_900);
    expect(cents(0)).toBe(0);
    expect(cents(-62_500)).toBe(-62_500);
    expect(() => cents(19.99)).toThrow(/safe integer/);
    expect(() => cents(Number.NaN)).toThrow(/safe integer/);
  });

  it("adds and subtracts without leaving the integer domain", () => {
    expect(addCents(cents(180_000), cents(219_000))).toBe(399_000);
    expect(subtractCents(cents(151_900), cents(62_500))).toBe(89_400);
  });

  it("formats dollars from cents", () => {
    expect(formatUsd(cents(151_900))).toBe("$1,519.00");
    expect(formatUsd(cents(370_900))).toBe("$3,709.00");
    expect(formatUsd(cents(62_500))).toBe("$625.00");
    expect(formatUsd(cents(-62_500))).toBe("-$625.00");
  });

  it("parses JSON cents and rejects fractional JSON", () => {
    expect(centsSchema.parse(4_000_000)).toBe(4_000_000);
    expect(centsSchema.safeParse(10.5).success).toBe(false);
  });
});

describe("annual rates", () => {
  it("accepts the plan's decimal rates and rejects percent points", () => {
    expect(annualRate(0.095)).toBe(0.095);
    expect(annualRate(0.2499)).toBe(0.2499);
    expect(annualRate(0.0375)).toBe(0.0375);
    expect(() => annualRate(9.5)).toThrow(/decimals/);
    expect(annualRateSchema.safeParse(0.095).success).toBe(true);
    expect(annualRateSchema.safeParse(9.5).success).toBe(false);
  });
});
