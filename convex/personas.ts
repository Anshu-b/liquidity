/**
 * @module
 * Planned seed cloning. Agent B copies `data/demo` into session-scoped rows.
 * Test-only persona ids never enter `demoSessions.personaId`.
 */
export const PLANNED_PERSONA_FUNCTIONS = ["clonePersonaSeed"] as const;

/** What a clone must copy, and what it must not mark as a live provider observation. */
export const CLONE_RULES = [
  "Copy accounts, holdings, properties, obligations, inflows, and policy from the validated seed.",
  "Keep origin scenario. Do not relabel fixture rows as nessie_sandbox.",
  "Leave executionEnabled false unless a later verified provider path sets it for a sandbox account.",
] as const;
