/**
 * @module
 * Hook for the custom sandbox planner.
 *
 * The main demo does not import the sandbox. A build that has
 * `POST /api/custom/analyze` registers a source at startup. Until then, a
 * `custom` chat returns a plain error and does not call the model.
 */

/** Plain-language lines, or a validation error safe to show. */
export type CustomPlanDescription = { ok: true; lines: string[] } | { ok: false; error: string };

/** Recomputes one custom situation the same way the sandbox route does. */
export interface CustomPlanSource {
  /**
   * @param payload - `{ situation, marketShock? }`. Amounts are cents. `marketShock` is `0` or `0.25`.
   * @returns Lines from the engine view, or a field error.
   * Side effects: none.
   */
  describe(payload: unknown): CustomPlanDescription;
}

let source: CustomPlanSource | null = null;

/**
 * Installs the sandbox planner. Tests pass null to clear it.
 *
 * @param next - The planner, or null.
 * @returns Nothing.
 * Side effects: replaces the process-local source.
 */
export function setCustomPlanSource(next: CustomPlanSource | null): void {
  source = next;
}

/**
 * Describes a custom situation when a planner is registered.
 *
 * @param payload - The sandbox body. This module does not trust its numbers.
 * @returns The planner's lines, or an error when this build has no sandbox.
 * Side effects: none beyond the planner.
 */
export function describeCustomPlan(payload: unknown): CustomPlanDescription {
  if (!source) {
    return { ok: false, error: "The custom sandbox is not part of this build." };
  }
  return source.describe(payload);
}
