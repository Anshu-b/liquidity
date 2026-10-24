/**
 * @module
 * Schema version for every shared contract and seeded fixture.
 *
 * Bump this only in a pull request that changes `lib/contracts` or the demo
 * oracles. Feature work must not invent a parallel version constant.
 */

/**
 * Version of the shared contract surface.
 * `2026-10-24.1` is the scaffold published with the Cal Hacks plan.
 */
export const CONTRACT_SCHEMA_VERSION = "2026-10-24.1" as const;

export type ContractSchemaVersion = typeof CONTRACT_SCHEMA_VERSION;
