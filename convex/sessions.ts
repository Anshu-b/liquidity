/**
 * @module
 * Planned session mutations. Agent B replaces this stub.
 *
 * Do not import `./_generated/server` here. That module appears only after
 * `npx convex dev`, which needs credentials this repository does not have.
 * The scaffold typechecks without it.
 */

/** Functions Agent B will register as Convex mutations and queries. */
export const PLANNED_SESSION_FUNCTIONS = [
  "createDemoSession",
  "readDemoSession",
  "resetDemoSession",
] as const;

/**
 * Rules the implementation has to keep. They are documentation the typechecker
 * retains as a value so this file is not an empty module.
 */
export const SESSION_INVARIANTS = [
  "Generate a 256-bit session id and a separate 256-bit secret.",
  "Store only SHA-256 of the secret.",
  "Set an HttpOnly, SameSite=Lax cookie named liquidity_demo. Secure in production.",
  "Expire the session 24 hours after creation.",
  "Accept persona ids alex and jordan only.",
  "Reset clones a fresh seed into a new snapshot version and does not keep the previous balances.",
] as const;
