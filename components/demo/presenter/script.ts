/**
 * @module
 * Presenter beats for the judge path.
 * Each step is one click or one look. Forward cues are idempotent in the controller.
 */

/** What advancing onto the step does. Looking steps have no cue. */
export type PresenterCue =
  "delay-payroll" | "open-approval" | "approve" | "activity" | "jordan" | "market-drop" | "capital";

/** One spoken beat. Titles are the on-screen indicator. */
export interface PresenterStep {
  id: string;
  title: string;
  hint: string;
  /** Fired only when moving forward onto this step. */
  forward?: PresenterCue;
}

/** The 90-second path, in order. Index 0 is the opening Alex plan. */
export const PRESENTER_STEPS: readonly PresenterStep[] = [
  {
    id: "alex-plan",
    title: "Alex · conditional plan",
    hint: "Point at the $1,519 savings total and the November 5 card. Payroll is still October 30.",
  },
  {
    id: "delay",
    title: "Delay paycheck 8 days",
    hint: "Payroll moves eight days. The funding total stays unpublished until optimizeFunding returns.",
    forward: "delay-payroll",
  },
  {
    id: "replan",
    title: "Replan · $3,709",
    hint: "Savings funding is $3,709. Floors hold. CREAO is investigating and is not a completed run.",
  },
  {
    id: "approve-open",
    title: "Review the plan",
    hint: "The drawer is open. Approving records a decision. It does not post a transfer.",
    forward: "open-approval",
  },
  {
    id: "approve",
    title: "Approve",
    hint: "The decision is stored. Execution stays withheld until a live Nessie acknowledgement.",
    forward: "approve",
  },
  {
    id: "audit",
    title: "Audit trail",
    hint: "Approved plan v2 and NESSIE_NOT_CONFIGURED. There is no sandbox-posted row.",
    forward: "activity",
  },
  {
    id: "jordan",
    title: "Jordan · Capital Studio",
    hint: "Compare ways to fund $40,000. The chosen cost is estimatedCostCents from the engine. The portfolio breakdown and illustrative federal tax are on this screen, with protected assets and the modeled sale comparison. Nothing is traded.",
    forward: "jordan",
  },
  {
    id: "stress",
    title: "25% market drop",
    hint: "The haircut is illustrative. Capacity is quoteExistingDraw, not a live market quote.",
    forward: "market-drop",
  },
  {
    id: "heloc",
    title: "HELOC excluded · safe to spend",
    hint: "Home equity is not an existing facility. Safe to spend is the protected-lane engine figure.",
    forward: "capital",
  },
];
