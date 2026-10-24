/**
 * @module
 * Which demo events a persona can accept.
 *
 * `payroll_delayed` needs an unverified inflow. `market_drop_25pct` needs a
 * holding. The other two events are questions the person can ask of either
 * seed. Convex records the event and invalidates plans. It does not reprice
 * holdings or move a paycheck date. The Next handler applies the event when
 * it calls the finance engine.
 */

/** Demo events the scenario mutation accepts. */
export type ScenarioEventName =
  "payroll_delayed" | "emergency_expense" | "reject_transfer" | "market_drop_25pct";

/** Counts taken from the session's current seed rows. */
export interface ScenarioFacts {
  unverifiedInflowCount: number;
  holdingCount: number;
}

/**
 * Rejects an event the current seed cannot represent.
 *
 * @param event - Requested injection.
 * @param facts - Counts from this session only.
 * @returns Ok, or a stable reason. Does not write.
 * Side effects: none.
 */
export function scenarioCompatible(
  event: ScenarioEventName,
  facts: ScenarioFacts,
): { ok: true } | { ok: false; reasonCode: "SCENARIO_INCOMPATIBLE"; message: string } {
  if (event === "payroll_delayed" && facts.unverifiedInflowCount < 1) {
    return {
      ok: false,
      reasonCode: "SCENARIO_INCOMPATIBLE",
      message: "This persona has no unverified inflow to delay.",
    };
  }
  if (event === "market_drop_25pct" && facts.holdingCount < 1) {
    return {
      ok: false,
      reasonCode: "SCENARIO_INCOMPATIBLE",
      message: "This persona has no holdings to stress.",
    };
  }
  return { ok: true };
}
