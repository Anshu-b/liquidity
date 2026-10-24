/**
 * Locks the fixture screen model to the published oracles.
 * Designer estimates (safe-to-spend, Jordan's costs) stay unpublished.
 */
import { describe, expect, it } from "vitest";
import { alexOracle, alexPersona, jordanOracle, jordanPersona } from "@/lib/demo";
import { createInitialDemoState, demoReducer } from "@/components/demo/state/reducer";
import { buildDemoScreenModel } from "@/components/demo/view-model/fromFixtures";
import type { DemoState } from "@/components/demo/state/types";

function modelFor(state: DemoState) {
  return buildDemoScreenModel({
    state,
    alexSeed: alexPersona,
    alexOracle,
    jordanSeed: jordanPersona,
    jordanOracle,
  });
}

function initialState(): DemoState {
  return createInitialDemoState({
    jordanNeedCents: jordanOracle.needCents,
    jordanHorizonDays: jordanOracle.horizonDays,
    jordanRepaymentMonths: jordanOracle.repaymentMonths,
  });
}

describe("demo screen model", () => {
  it("shows the on-time oracle and refuses an invented safe-to-spend", () => {
    const model = modelFor(initialState());
    expect(model.autopilot.net.amountCents).toBe(
      alexOracle.onTimePayroll.netSavingsContributionCents,
    );
    expect(model.autopilot.safeToSpend.amount.amountCents).toBeNull();
    expect(model.providers.every((provider) => provider.status === "not_configured")).toBe(true);
    expect(model.providers.every((provider) => provider.liveCallVerified === false)).toBe(true);
    expect(model.capital.strategies.every((strategy) => strategy.cost.amountCents === null)).toBe(
      true,
    );
  });

  it("replans to the delayed oracle without marking a sandbox post", () => {
    const delayed = demoReducer(initialState(), { type: "delay-payroll" });
    const model = modelFor(delayed);
    expect(model.autopilot.net.amountCents).toBe(
      alexOracle.delayedPayroll.netSavingsContributionCents,
    );
    expect(model.autopilot.banner?.after?.amountCents).toBe(370_900);
    expect(model.autopilot.banner?.before?.amountCents).toBe(151_900);
    const cardRow = model.autopilot.works.find((row) => row.id === "alex-wi-card-utilities");
    expect(cardRow?.amountCents).toBe(308_400);
    expect(model.autopilot.creao.pending).toBe(true);
    expect(model.autopilot.creao.body).toMatch(/not a completed agent run/i);

    const approved = demoReducer(delayed, { type: "approve" });
    const after = modelFor(approved);
    expect(after.activity.rows.some((row) => row.title === "Approved plan v2")).toBe(true);
    expect(
      after.activity.rows.some((row) => row.reasonCode === "NESSIE_NOT_CONFIGURED" && !row.allowed),
    ).toBe(true);
    expect(approved.audit.some((event) => event.eventType === "sandbox_provider_confirmed")).toBe(
      false,
    );
    expect(after.autopilot.works.some((row) => row.statusLabel.includes("POSTED"))).toBe(false);
  });

  it("scales Jordan's marks for the 25% stress and still publishes no cost", () => {
    const stressed = demoReducer(initialState(), { type: "toggle-market-drop" });
    const model = modelFor(stressed);
    expect(model.capital.stress.securitiesAfter).toBe(10_875_000);
    expect(model.capital.stress.headroomAfter).toBe(1_437_500);
    expect(model.capital.stress.borrowingAfter).toBe(5_437_500);
    expect(model.capital.comparison.every((row) => row.cost.amountCents === null)).toBe(true);
  });
});
