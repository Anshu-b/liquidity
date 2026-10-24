import { describe, expect, it } from "vitest";
import { loadSeed, loadSeedFromUnknown, SeedError, seedFacts } from "@/convex/seeds";
import { scenarioCompatible } from "@/convex/lib/scenarioCompat";
import { planCentsAreIntegers } from "@/convex/lib/money";
import { decideProviderFinish, deriveProviderStatus } from "@/convex/lib/providerRun";
import alexJson from "@/data/demo/alex.json";

describe("seed clone", () => {
  it("copies Alex checking cents and keeps execution disabled", () => {
    const rows = loadSeed("ses_test", "alex");
    const checking = rows.accounts.find((account) => account.accountId === "alex-checking");
    expect(checking).toMatchObject({
      sessionId: "ses_test",
      balanceCents: 180000,
      executionEnabled: false,
    });
    expect(checking?.observation).toMatchObject({ origin: "scenario", verification: "confirmed" });
    expect(rows.accounts.every((account) => account.executionEnabled === false)).toBe(true);
    expect(rows.inflows).toHaveLength(2);
    expect(rows.hypotheticalFacilities).toHaveLength(0);
  });

  it("copies Jordan's line, lots, and hypothetical HELOC disclosure", () => {
    const rows = loadSeed("ses_test", "jordan");
    const line = rows.accounts.find((account) => account.accountId === "jordan-sbloc");
    expect(line).toMatchObject({
      creditFacility: "sbloc",
      creditLimitCents: 6_000_000,
      executionEnabled: false,
      creditTerms: {
        rateVariability: "variable",
        maxLtv: 0.5,
        collateralAccountIds: ["jordan-brokerage"],
      },
    });
    const lot = rows.holdings
      .flatMap((holding) => holding.lots as { id: string; remainingCostBasisCents: number }[])
      .find((item) => item.id === "jordan-lot-a");
    expect(lot?.remainingCostBasisCents).toBe(4_500_000);
    expect(rows.hypotheticalFacilities[0]).toMatchObject({
      sessionId: "ses_test",
      personaId: "jordan",
      disclosure: "Not an existing facility—requires application",
      eligibleForDueDateFeasibility: false,
      scenarioOnly: true,
    });
    expect(rows.properties[0]).toMatchObject({
      personaId: "jordan",
      estimatedValueCents: 90_000_000,
    });
  });

  it("forces executionEnabled false and rejects a live origin", () => {
    const mutated = structuredClone(alexJson) as {
      accounts: { executionEnabled: boolean; observation: { origin: string } }[];
    };
    mutated.accounts[0].executionEnabled = true;
    const rows = loadSeedFromUnknown("ses_test", "alex", mutated);
    expect(rows.accounts[0]?.executionEnabled).toBe(false);

    mutated.accounts[0].observation.origin = "nessie_sandbox";
    expect(() => loadSeedFromUnknown("ses_test", "alex", mutated)).toThrow(SeedError);
  });
});

describe("scenario compatibility", () => {
  it("allows Alex payroll and rejects Jordan payroll", () => {
    const alex = seedFacts("alex");
    const jordan = seedFacts("jordan");
    expect(scenarioCompatible("payroll_delayed", alex).ok).toBe(true);
    expect(scenarioCompatible("payroll_delayed", jordan)).toMatchObject({
      ok: false,
      reasonCode: "SCENARIO_INCOMPATIBLE",
    });
    expect(scenarioCompatible("market_drop_25pct", alex).ok).toBe(true);
    expect(scenarioCompatible("market_drop_25pct", jordan).ok).toBe(true);
    expect(scenarioCompatible("emergency_expense", jordan).ok).toBe(true);
    expect(scenarioCompatible("reject_transfer", alex).ok).toBe(true);
  });

  it("rejects a market drop when the session has no holdings", () => {
    expect(
      scenarioCompatible("market_drop_25pct", { unverifiedInflowCount: 0, holdingCount: 0 }).ok,
    ).toBe(false);
  });
});

describe("plan cents and provider finish", () => {
  it("requires integer cents and allows a null infeasible cost", () => {
    const forecast = {
      checkingClosingCents: 100000,
      savingsClosingCents: 200000,
      protectedClosingCents: 100000,
      conditionalClosingCents: 150000,
    };
    expect(
      planCentsAreIntegers({
        estimatedCostCents: null,
        actions: [{ amountCents: 62500 }],
        costBreakdown: { fees: 0 },
        forecast: [forecast],
      }),
    ).toBe(true);
    expect(
      planCentsAreIntegers({
        estimatedCostCents: 1.5,
        actions: [{ amountCents: 1 }],
        costBreakdown: {},
        forecast: [forecast],
      }),
    ).toBe(false);
  });

  it("finishes a pending run only with a reference, an empty body, or an error code", () => {
    expect(decideProviderFinish({ currentStatus: "pending", nextStatus: "completed" }).kind).toBe(
      "deny",
    );
    expect(
      decideProviderFinish({
        currentStatus: "pending",
        nextStatus: "completed",
        externalReference: "nessie_tx_1",
      }).kind,
    ).toBe("allow");
    expect(
      decideProviderFinish({
        currentStatus: "pending",
        nextStatus: "completed",
        errorCode: "EMPTY_BODY",
      }).kind,
    ).toBe("allow");
    expect(decideProviderFinish({ currentStatus: "pending", nextStatus: "failed" }).kind).toBe(
      "deny",
    );
    expect(
      decideProviderFinish({
        currentStatus: "pending",
        nextStatus: "timed_out",
        errorCode: "TIMEOUT",
      }).kind,
    ).toBe("allow");
    expect(decideProviderFinish({ currentStatus: "pending", nextStatus: "pending" }).kind).toBe(
      "deny",
    );
  });

  it("replays an identical finish and refuses a second different status", () => {
    expect(
      decideProviderFinish({
        currentStatus: "completed",
        nextStatus: "completed",
        externalReference: "run_1",
        storedExternalReference: "run_1",
      }).kind,
    ).toBe("replay");
    expect(
      decideProviderFinish({
        currentStatus: "completed",
        nextStatus: "failed",
        errorCode: "LATE",
        storedExternalReference: "run_1",
      }).kind,
    ).toBe("deny");
  });

  it("derives connected only from a completed run", () => {
    expect(deriveProviderStatus("claude", []).status).toBe("not_configured");
    expect(deriveProviderStatus("claude", []).liveCallVerified).toBe(false);
    const completed = deriveProviderStatus("creao", [
      {
        status: "completed",
        startedAt: "2026-10-24T00:00:01.000Z",
        finishedAt: "2026-10-24T00:00:02.000Z",
      },
    ]);
    expect(completed).toMatchObject({ status: "connected", liveCallVerified: true });
    expect(
      deriveProviderStatus("nessie", [{ status: "pending", startedAt: "2026-10-24T00:00:03.000Z" }])
        .status,
    ).toBe("degraded");
  });
});
