/**
 * @module
 * Demo-session material.
 *
 * Convex `createDemoSession` mints the 256-bit token and stores SHA-256 of it.
 * The route adopts that token. `issueDemoSession` is the same shape for tests
 * that need a CSPRNG secret without a deployment. Neither function stores the
 * secret.
 */
import { randomBytes } from "node:crypto";
import type { DemoPersonaId } from "@/lib/contracts";

/** Cookie name. HttpOnly, SameSite=Lax, Secure in production. */
export const DEMO_COOKIE_NAME = "liquidity_demo";

/** Anonymous sessions last 24 hours. Matches Convex `SESSION_TTL_MS`. */
export const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/** Material that goes into the signed cookie. The secret is never stored in Convex. */
export interface IssuedDemoSession {
  sessionId: string;
  sessionSecret: string;
  personaId: DemoPersonaId;
  expiresAt: string;
}

/**
 * Draws a local session id and a 256-bit token.
 *
 * Production routes do not call this. Convex mints the token so the hash it
 * stores matches the cookie. This function exists so tests can exercise the
 * same 32-byte secret without a deployment.
 *
 * @param personaId - `alex` or `jordan`. It is a label, not proof of identity.
 * @returns A new id and secret. The caller may hash the secret with `hashSessionToken`.
 * @throws If the CSPRNG fails.
 * Side effects: reads the CSPRNG. Does not set a cookie.
 */
export function issueDemoSession(personaId: DemoPersonaId): IssuedDemoSession {
  const sessionSecret = randomBytes(32).toString("hex");
  const sessionId = `ses_${randomBytes(16).toString("hex")}`;
  const expiresAt = new Date(Date.now() + DEMO_SESSION_TTL_MS).toISOString();
  return { sessionId, sessionSecret, personaId, expiresAt };
}

/**
 * Packages a session Convex already created.
 *
 * @param issued - Fields from `sessions.createDemoSession`. `sessionToken` is the secret.
 * @returns The cookie material. The hash stays in Convex.
 * @throws Never. An expired timestamp is still returned; Convex rejects it later.
 * Side effects: none.
 */
export function adoptConvexSession(issued: {
  sessionId: string;
  sessionToken: string;
  personaId: DemoPersonaId;
  expiresAt: string;
}): IssuedDemoSession {
  return {
    sessionId: issued.sessionId,
    sessionSecret: issued.sessionToken,
    personaId: issued.personaId,
    expiresAt: issued.expiresAt,
  };
}
