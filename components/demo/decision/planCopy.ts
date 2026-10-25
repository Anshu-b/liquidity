/**
 * @module
 * Headlines for a plan status.
 *
 * The word "funded" is used only for an executed plan. A ready or feasible
 * plan can cover bills and still have moved nothing. This module does not
 * read a balance or call the engine.
 */

/** Shown when the engine status is infeasible. */
export const INFEASIBLE_HEADLINE =
  "No feasible funding strategy found under your current constraints.";

/**
 * Engine headlines begin with one of these clauses.
 * A machine fact such as `Plan … is infeasible` does not match, so the screen
 * derives a sentence from `status` instead of quoting it.
 */
const ENGINE_HEADLINE =
  /^(No feasible funding strategy|This proposal|This plan|This what-if|This is the current forecast|The sandbox action was executed|The action failed)\b/;

/**
 * Alex Autopilot heading.
 *
 * @param status - `FundingPlan.status`, or the analysis status `feasible`.
 * @param delayed - True when the paycheck delay is the story on screen.
 * @returns A sentence. Infeasible wins over the delay sentence. `funded` appears only for `executed`.
 * Side effects: none.
 */
export function planHeadline(status: string, delayed = false): string {
  if (status === "infeasible") return INFEASIBLE_HEADLINE;
  if (delayed) {
    return "Payroll moved eight days. The original plan depended on an inflow that is not there.";
  }
  if (status === "executed") {
    return "The sandbox action was executed after it was accepted. That is the only state in which this plan was funded.";
  }
  if (status === "ready" || status === "feasible") {
    return "This plan can cover the bills from checking and savings. Nothing has moved.";
  }
  if (status === "needs_approval" || status === "conditional") {
    return "A plan is ready for review. Nothing moves until you approve it.";
  }
  return "The engine returned a plan. It is not marked ready.";
}

/**
 * Jeronimo decision heading. Same status gate, without Alex's bill sentence.
 *
 * @param status - Analysis status. `conditional` is treated as needing approval.
 * @returns A sentence. `funded` appears only when the status is `executed`.
 * Side effects: none.
 */
export function decisionHeadline(status: string): string {
  if (status === "infeasible") return INFEASIBLE_HEADLINE;
  if (status === "ready" || status === "feasible") return "The engine found a feasible way to pay.";
  if (status === "needs_approval" || status === "conditional") {
    return "Approval needed before anything moves.";
  }
  if (status === "executed") {
    return "The sandbox action was executed after it was accepted. That is the only state in which this plan was funded.";
  }
  return "The engine returned a plan. It is not marked ready.";
}

/**
 * Heading for the Autopilot panel.
 *
 * Prefers the first explanation fact when the engine already wrote a status
 * headline. Otherwise derives the sentence from `status`.
 *
 * @param input.status - Stored plan status.
 * @param input.delayed - True when the paycheck delay is on screen.
 * @param input.explanationFacts - Facts stored on the plan, first entry first.
 * @returns One sentence. An infeasible plan does not say funded.
 * Side effects: none.
 */
export function autopilotHeading(input: {
  status: string;
  delayed?: boolean;
  explanationFacts?: readonly string[];
}): string {
  const fact = input.explanationFacts?.[0]?.trim();
  if (fact && ENGINE_HEADLINE.test(fact)) return fact;
  return planHeadline(input.status, input.delayed === true);
}
