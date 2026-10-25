/**
 * Autopilot and Jeronimo headlines.
 * `funded` is reserved for an executed plan.
 */
import { describe, expect, it } from "vitest";
import {
  INFEASIBLE_HEADLINE,
  autopilotHeading,
  decisionHeadline,
  planHeadline,
} from "@/components/demo/decision/planCopy";

describe("plan headlines", () => {
  it("uses the infeasible sentence and does not say funded", () => {
    expect(planHeadline("infeasible", true)).toBe(INFEASIBLE_HEADLINE);
    expect(planHeadline("infeasible")).not.toMatch(/\bfunded\b/i);
    expect(decisionHeadline("infeasible")).toBe(INFEASIBLE_HEADLINE);
  });

  it("does not call a ready or feasible plan funded", () => {
    expect(planHeadline("ready")).toBe(
      "This plan can cover the bills from checking and savings. Nothing has moved.",
    );
    expect(planHeadline("feasible")).not.toMatch(/\bfunded\b/i);
    expect(decisionHeadline("feasible")).toBe("The engine found a feasible way to pay.");
    expect(decisionHeadline("ready")).not.toMatch(/\bfunded\b/i);
    expect(planHeadline("needs_approval")).not.toMatch(/\bfunded\b/i);
    expect(decisionHeadline("conditional")).toBe("Approval needed before anything moves.");
  });

  it("says funded only after execution", () => {
    expect(planHeadline("executed")).toMatch(/\bfunded\b/);
    expect(decisionHeadline("executed")).toMatch(/only state in which this plan was funded/);
  });

  it("keeps the payroll sentence when the delay is the story and the plan is not infeasible", () => {
    expect(planHeadline("needs_approval", true)).toMatch(/Payroll moved eight days/);
  });

  it("prefers an engine headline and ignores a machine fact", () => {
    const engine =
      "No feasible funding strategy found under your current constraints. Verified checking data is missing, so no balance was invented.";
    expect(
      autopilotHeading({
        status: "infeasible",
        explanationFacts: [engine, "Plan cash is infeasible."],
      }),
    ).toBe(engine);
    expect(
      autopilotHeading({
        status: "infeasible",
        explanationFacts: ["Plan cash is infeasible for rent."],
      }),
    ).toBe(INFEASIBLE_HEADLINE);
    expect(
      autopilotHeading({
        status: "ready",
        explanationFacts: [
          "This proposal can cover the bills from checking and savings and holds the reserves. Nothing has moved.",
        ],
      }),
    ).toMatch(/^This proposal/);
  });
});
