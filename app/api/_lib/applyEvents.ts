/**
 * @module
 * Applies recorded scenario events before the finance engine runs.
 *
 * Convex stores the event and does not move a paycheck. Eight calendar days
 * is the demo's delay. The November 13 paycheck is left alone because only the
 * earliest unverified inflow moves.
 */
import type { Inflow, Obligation, ScenarioEventName } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { addCalendarDays } from "@/lib/finance";

/** Days the stress control adds to the earliest unverified inflow. */
export const PAYROLL_DELAY_DAYS = 8;

/** The plan's named unexpected expense, in cents. */
export const EMERGENCY_EXPENSE_CENTS = 120_000;

/** Id of the obligation the handler adds. It is not in the seed. */
export const EMERGENCY_OBLIGATION_ID = "scenario-emergency-expense";

/** Snapshot slice the planner is allowed to change for one run. */
export interface AppliedScenario {
  inflows: Inflow[];
  obligations: Obligation[];
  /** `0.25` when the drop is on. `0` otherwise. Not a percent. */
  stressMarketDrop: number;
  payrollDelayed: boolean;
  emergency: boolean;
}

/**
 * Copies inflows and obligations with the recorded events applied.
 *
 * @param input.asOfDate - Scenario date `YYYY-MM-DD`. The emergency bill is due that day.
 * @param input.inflows - Seed inflows. Unverified cash is not confirmed.
 * @param input.obligations - Seed obligations, integer cents.
 * @param input.events - Events in insertion order. Repeats do not stack the delay or the bill.
 * @param input.stressHeader - `0` or `0.25` from the plan request. When set, it wins over events
 *   so the presenter can turn the drop off. Scenario rows are append-only.
 * @returns A new pair of arrays. The inputs are not mutated.
 * Side effects: none.
 */
export function applyScenarioEvents(input: {
  asOfDate: string;
  inflows: readonly Inflow[];
  obligations: readonly Obligation[];
  events: readonly { event: ScenarioEventName }[];
  stressHeader: 0 | 0.25 | null;
}): AppliedScenario {
  const payrollDelayed = input.events.some((event) => event.event === "payroll_delayed");
  const emergency = input.events.some((event) => event.event === "emergency_expense");
  const recordedDrop = input.events.some((event) => event.event === "market_drop_25pct");
  const stressMarketDrop = input.stressHeader ?? (recordedDrop ? 0.25 : 0);

  let inflows = input.inflows.map((inflow) => ({ ...inflow }));
  if (payrollDelayed) {
    const target = earliestUnverified(inflows);
    if (target) {
      inflows = inflows.map((inflow) =>
        inflow.id === target.id
          ? { ...inflow, expectedOn: addCalendarDays(inflow.expectedOn, PAYROLL_DELAY_DAYS) }
          : inflow,
      );
    }
  }

  let obligations = input.obligations.map((obligation) => ({ ...obligation }));
  if (emergency && !obligations.some((obligation) => obligation.id === EMERGENCY_OBLIGATION_ID)) {
    obligations = [
      ...obligations,
      {
        id: EMERGENCY_OBLIGATION_ID,
        type: "invoice",
        title: "Unexpected expense",
        amountCents: cents(EMERGENCY_EXPENSE_CENTS),
        dueDate: input.asOfDate as Obligation["dueDate"],
        status: "upcoming",
        verified: true,
      },
    ];
  }

  return { inflows, obligations, stressMarketDrop, payrollDelayed, emergency };
}

function earliestUnverified(inflows: readonly Inflow[]): Inflow | undefined {
  return inflows
    .filter((inflow) => !inflow.verified)
    .sort((left, right) => (left.expectedOn < right.expectedOn ? -1 : 1))[0];
}
