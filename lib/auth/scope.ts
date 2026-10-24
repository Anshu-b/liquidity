/**
 * @module
 * Session scope checks. Every read and mutation goes through here.
 *
 * The hash compare happens inside Convex (`SHA-256(token)` versus `secretHash`).
 * This module parses the cookie and asks the caller-supplied lookup, which is
 * the Convex read. A passing check is still not a substitute for the mutation
 * re-checking ownership.
 */
import type { DemoPersonaId } from "@/lib/contracts";
import { activeDemoSession, decodeDemoCookie, type StoredDemoSession } from "@/lib/auth/cookie";
import { DemoAuthError } from "@/lib/auth/errors";

/** Result of comparing a presented cookie secret to the stored hash. */
export interface SessionScope {
  sessionId: string;
  personaId: DemoPersonaId;
  snapshotVersion: number;
}

/**
 * Verifies the cookie against Convex and returns the scope.
 *
 * @param cookieValue - Raw `liquidity_demo` cookie. Never log this.
 * @param lookup - Reads the session. Convex returns the scope only when the token hash matches.
 * @returns The session scope. `snapshotVersion` is the compare-and-swap counter, not cents.
 * @throws DemoAuthError `UNAUTHENTICATED` when the cookie is missing, malformed, or the lookup rejects it.
 * Side effects: the lookup may read Convex. This function does not.
 */
export async function verifyDemoScope(
  cookieValue: string | undefined,
  lookup: (session: StoredDemoSession) => Promise<SessionScope>,
): Promise<SessionScope> {
  const jar = decodeDemoCookie(cookieValue);
  const session = jar ? activeDemoSession(jar) : null;
  if (!jar || !session) {
    throw new DemoAuthError("UNAUTHENTICATED", "Demo session is missing.");
  }
  try {
    const scope = await lookup(session);
    if (scope.personaId !== jar.active || scope.sessionId !== session.sessionId) {
      throw new DemoAuthError("UNAUTHENTICATED", "Demo session is missing.");
    }
    return scope;
  } catch (error) {
    if (error instanceof DemoAuthError) throw error;
    throw new DemoAuthError("UNAUTHENTICATED", "Session token is not valid.");
  }
}
