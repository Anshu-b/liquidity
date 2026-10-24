/**
 * @module
 * Demo-session cookie contract. Agent E implements signing and verification.
 * The scaffold does not mint a secret and does not set a cookie.
 */
import type { DemoPersonaId } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** Cookie name. HttpOnly, SameSite=Lax, Secure in production. */
export const DEMO_COOKIE_NAME = "liquidity_demo";

/** Anonymous sessions last 24 hours. */
export const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/** Material that goes into the signed cookie. The secret is never stored in Convex. */
export interface IssuedDemoSession {
  sessionId: string;
  sessionSecret: string;
  personaId: DemoPersonaId;
  expiresAt: string;
}

/**
 * Creates an opaque session. Not implemented in the scaffold.
 *
 * @param _personaId - `alex` or `jordan`.
 * @returns A new id and secret. The caller sets the cookie and stores the hash.
 * @throws Always, until Agent E replaces this stub.
 * Side effects: none in the stub. The implementation must use a CSPRNG.
 */
export function issueDemoSession(_personaId: DemoPersonaId): IssuedDemoSession {
  return notImplemented("lib/auth/demoSession.ts");
}
