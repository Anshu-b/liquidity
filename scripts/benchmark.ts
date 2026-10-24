/**
 * Runs the finance engine over the demo personas and the numeric edge fixtures.
 *
 * The report timestamp is the scenario date. Durations use `performance.now`.
 * A cost delta is recorded only when both the chosen plan and the baseline are
 * feasible. An infeasible baseline is not described as money saved.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { isoDate } from "@/lib/contracts";
import { alexPersona, jordanPersona } from "@/lib/demo";
import type { PersonaSeed } from "@/lib/demo/schema";
import { buildBaseline, optimizeFunding, type OptimizeInput } from "@/lib/finance";
import { loadTestingPersona } from "../tests/unit/support";

const SCENARIO_INSTANT = "2026-10-24T00:00:00.000Z";

interface FixtureReport {
  id: string;
  status: string;
  feasible: boolean;
  estimatedCostCents: number | null;
  savingsTransferCents: number;
  floorBreaches: number;
  elapsedMs: number;
  baselines: {
    id: string;
    status: string;
    feasible: boolean;
    estimatedCostCents: number | null;
    /** Present only when both sides produced a modeled cost. */
    costDeltaCents?: number;
  }[];
}

function inputOf(persona: PersonaSeed, extra: Partial<OptimizeInput> = {}): OptimizeInput {
  return {
    asOfDate: persona.asOfDate,
    horizonDays: 60,
    accounts: persona.accounts,
    obligations: persona.obligations,
    inflows: persona.inflows,
    policy: persona.policy,
    transactions: persona.transactions,
    holdings: persona.holdings,
    properties: persona.properties,
    hypotheticalFacilities: persona.hypotheticalFacilities,
    obligationIds: persona.obligations
      .filter((obligation) => obligation.status !== "paid")
      .map((obligation) => obligation.id),
    createdAt: SCENARIO_INSTANT,
    ...extra,
  };
}

function savingsTransfer(actions: { kind: string; amountCents: number }[]): number {
  return actions
    .filter((action) => action.kind === "savings_transfer")
    .reduce((total, action) => total + action.amountCents, 0);
}

function runFixture(
  id: string,
  persona: PersonaSeed,
  extra: Partial<OptimizeInput> = {},
): FixtureReport {
  const input = inputOf(persona, extra);
  const started = performance.now();
  const decision = optimizeFunding(input);
  const elapsedMs = Math.round((performance.now() - started) * 1000) / 1000;
  const feasible = decision.plan.status !== "infeasible";
  const baselines = (["checking_only", "checking_then_savings", "fixed_due_date"] as const).map(
    (baselineId) => {
      const baseline = buildBaseline(baselineId, input, input.obligationIds);
      const baselineFeasible = baseline.status !== "infeasible";
      const row: FixtureReport["baselines"][number] = {
        id: baselineId,
        status: baseline.status,
        feasible: baselineFeasible,
        estimatedCostCents: baseline.estimatedCostCents,
      };
      if (
        feasible &&
        baselineFeasible &&
        decision.plan.estimatedCostCents !== null &&
        baseline.estimatedCostCents !== null
      ) {
        row.costDeltaCents = baseline.estimatedCostCents - decision.plan.estimatedCostCents;
      }
      return row;
    },
  );
  return {
    id,
    status: decision.plan.status,
    feasible,
    estimatedCostCents: decision.plan.estimatedCostCents,
    savingsTransferCents: savingsTransfer(decision.plan.actions),
    floorBreaches: decision.forecast.reduce((total, day) => total + day.policyBreaches.length, 0),
    elapsedMs,
    baselines,
  };
}

const delayedAlex: PersonaSeed = {
  ...alexPersona,
  inflows: alexPersona.inflows.map((inflow) =>
    inflow.id === "alex-payroll-oct" ? { ...inflow, expectedOn: isoDate("2026-11-07") } : inflow,
  ),
};

const started = performance.now();
const onTime = optimizeFunding(inputOf(alexPersona));
const delayed = optimizeFunding(inputOf(delayedAlex));
const replanMs = Math.round((performance.now() - started) * 1000) / 1000;

const fixtures: FixtureReport[] = [
  runFixture("alex-on-time", alexPersona),
  runFixture("alex-payroll-delayed", delayedAlex),
  runFixture("jordan", jordanPersona),
  runFixture("jordan-stress-25", jordanPersona, { stressMarketDrop: 0.25 }),
];
for (let index = 1; index <= 12; index += 1) {
  const name = `t${String(index).padStart(2, "0")}`;
  const extra = name === "t08" ? { stressMarketDrop: 0.3 } : {};
  fixtures.push(runFixture(name, loadTestingPersona(name), extra));
}

const feasiblePlans = fixtures.filter((fixture) => fixture.feasible);
const plansWithFloorBreach = feasiblePlans.filter((fixture) => fixture.floorBreaches > 0).length;
const report = {
  generatedAt: SCENARIO_INSTANT,
  scenarioAsOf: "2026-10-24",
  note: "generatedAt is the scenario instant, not the wall clock. costDeltaCents is omitted when either side is infeasible.",
  reserveCompliance: {
    feasiblePlans: feasiblePlans.length,
    plansWithFloorBreach,
    ratio:
      feasiblePlans.length === 0
        ? 1
        : (feasiblePlans.length - plansWithFloorBreach) / feasiblePlans.length,
  },
  timeToReplan: {
    alexForecastHash: onTime.plan.forecastHash,
    delayedForecastHash: delayed.plan.forecastHash,
    hashesDiffer: onTime.plan.forecastHash !== delayed.plan.forecastHash,
    elapsedMs: replanMs,
    onTimeSavingsTransferCents: savingsTransfer(onTime.plan.actions),
    delayedSavingsTransferCents: savingsTransfer(delayed.plan.actions),
  },
  fixtures,
};

const destination = path.resolve("data/testing/benchmark-results.json");
writeFileSync(destination, `${JSON.stringify(report, null, 2)}\n`);

if (!report.timeToReplan.hashesDiffer) {
  console.error("Alex delay did not change the forecast hash.");
  process.exitCode = 1;
} else if (report.reserveCompliance.ratio !== 1) {
  console.error("A feasible plan breached a reserve floor.");
  process.exitCode = 1;
} else if (
  report.timeToReplan.onTimeSavingsTransferCents !== 151_900 ||
  report.timeToReplan.delayedSavingsTransferCents !== 370_900
) {
  console.error("Benchmark did not reproduce the Alex savings identities.");
  process.exitCode = 1;
} else {
  console.log(
    `Benchmark wrote ${fixtures.length} fixtures. Reserve compliance ${report.reserveCompliance.ratio}. Replan ${replanMs} ms.`,
  );
}
