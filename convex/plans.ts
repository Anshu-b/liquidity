/**
 * @module
 * Planned plan storage. The pure engine runs in the Next handler. These
 * functions persist the result and refuse a stale snapshot version.
 */
export const PLANNED_PLAN_FUNCTIONS = ["storeFundingPlan", "invalidatePlans"] as const;

/** Persistence rules for plan versions. */
export const PLAN_RULES = [
  "Compare expectedSnapshotVersion to demoSessions.snapshotVersion in the same mutation.",
  "Reject the write when they differ and record a denial audit event when that write is safe.",
  "Do not mark a plan executed from this module. Execution is a work-item transition.",
  "Invalidating a plan sets invalidated and does not delete the row.",
] as const;
