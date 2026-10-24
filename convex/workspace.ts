/**
 * @module
 * Planned workspace read. Returns the session-scoped snapshot the BFF maps onto
 * `workspaceSnapshotSchema`. No public unscoped query.
 */
export const PLANNED_WORKSPACE_FUNCTIONS = ["getWorkspaceSnapshot"] as const;

/** Read rules. The browser never calls this module directly. */
export const WORKSPACE_RULES = [
  "Require a verified session secret before reading any row.",
  "Filter every collection by that session id.",
  "Do not accept a persona id from the client as the scope.",
] as const;
