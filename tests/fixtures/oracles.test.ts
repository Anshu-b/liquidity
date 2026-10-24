/**
 * Fixture tests. They re-check the plan's published arithmetic. They do not
 * call `lib/finance`.
 */
import { describe, expect, it } from "vitest";
import { personaSeedSchema } from "@/lib/demo";
import { assertAlexOracle, assertJordanOracle } from "@/lib/demo/invariants";
import {
  alexOracle,
  alexPersona,
  edgeCaseCatalog,
  invalidIngestionFixture,
  jordanOracle,
  jordanPersona,
} from "@/lib/demo/personas";

describe("Alex oracle", () => {
  it("matches the plan's $1,519 / $3,709 / $625 identities", () => {
    expect(alexOracle.onTimePayroll.netSavingsContributionCents).toBe(151_900);
    expect(alexOracle.delayedPayroll.netSavingsContributionCents).toBe(370_900);
    expect(alexOracle.onTimePayroll.earlyTopUp.amountCents).toBe(62_500);
    expect(alexOracle.onTimePayroll.earlyTopUp.bufferedPaymentDate).toBe("2026-10-29");
    assertAlexOracle(alexPersona, alexOracle);
  });
});

describe("Jordan oracle", () => {
  it("matches the $40,000 need, the 9.5% line, and the ineligible HELOC", () => {
    expect(jordanOracle.needCents).toBe(4_000_000);
    expect(jordanOracle.horizonDays).toBe(60);
    expect(jordanOracle.sbloc.apr).toBe(0.095);
    expect(jordanOracle.hypotheticalHeloc.eligibleForFeasibility).toBe(false);
    expect(jordanOracle.costOracle).toBeNull();
    assertJordanOracle(jordanPersona, jordanOracle);
  });
});

describe("hidden fixtures", () => {
  it("lists T01 through T12 and rejects the invalid ingestion file", () => {
    expect(edgeCaseCatalog.personas.map((persona) => persona.id)).toEqual([
      "T01",
      "T02",
      "T03",
      "T04",
      "T05",
      "T06",
      "T07",
      "T08",
      "T09",
      "T10",
      "T11",
      "T12",
    ]);
    const parsed = personaSeedSchema.safeParse(invalidIngestionFixture);
    expect(parsed.success).toBe(false);
  });
});
