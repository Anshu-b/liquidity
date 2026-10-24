/**
 * @module
 * Planned provider-run storage.
 * Recording a run is not the same as calling the provider. Agent D performs the
 * call. Agent B stores the id, status, and external reference the call returned.
 * A fixture must not insert status completed.
 */
export const PLANNED_PROVIDER_FUNCTIONS = ["startProviderRun", "finishProviderRun"] as const;

/** Status rules. */
export const PROVIDER_RUN_RULES = [
  "pending is the only status a start may write.",
  "completed requires an external reference or an explicit empty-body reason from a real response.",
  "An unknown Nessie write stays unknown. Do not retry the transfer blindly.",
] as const;
