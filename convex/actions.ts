/**
 * @module
 * Planned work-item state machine.
 *
 * Enforce `LEGAL_WORK_TRANSITIONS` from `lib/contracts` inside the mutation.
 * Import it with a relative path (`../lib/contracts`) when the functions are real.
 * The actor is derived from the trusted session or from server role, never from
 * the request body. Browser-origin execute is rejected before this mutation, by
 * the route handler, with HTTP 403.
 */
export const PLANNED_ACTION_FUNCTIONS = ["transitionWorkItem"] as const;

/** Safety checks that sit next to the legal transition graph. */
export const ACTION_RULES = [
  "Only user approves, rejects, or cancels.",
  "Only gateway executes.",
  "Claude does not propose, approve, or execute.",
  "A repeated idempotency key returns the original result and does not post again.",
  "A stale snapshot version does not change balances.",
  "replan writes a new plan version and appends history. It does not edit the failed row away.",
] as const;
