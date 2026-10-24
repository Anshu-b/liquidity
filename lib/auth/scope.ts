/**
 * @module
 * Session scope checks. Agent E calls this on every read and mutation.
 * A passing check here is still not a substitute for the Convex mutation
 * re-checking ownership.
 */
import { notImplemented } from "@/lib/stub";

/** Result of comparing a presented cookie secret to the stored hash. */
export interface SessionScope {
  sessionId: string;
  personaId: "alex" | "jordan";
  snapshotVersion: number;
}

/**
 * Verifies the cookie secret against the stored hash and returns the scope.
 *
 * @param _cookieValue - Raw cookie. Never log this.
 * @returns The session scope.
 * @throws Always, until Agent E replaces this stub. The implementation returns
 * an unauthenticated error when the cookie is missing or expired.
 * Side effects: none in the stub.
 */
export function verifyDemoScope(_cookieValue: string | undefined): SessionScope {
  return notImplemented("lib/auth/scope.ts");
}
