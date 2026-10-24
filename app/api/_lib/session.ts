/**
 * @module
 * Cookie session open, switch, and reset.
 */
import { cookies } from "next/headers";
import type { DemoPersonaId } from "@/lib/contracts";
import {
  DEMO_COOKIE_NAME,
  adoptConvexSession,
  type IssuedDemoSession,
} from "@/lib/auth/demoSession";
import {
  activeDemoSession,
  decodeDemoCookie,
  type DemoCookieJar,
  type StoredDemoSession,
} from "@/lib/auth/cookie";
import { verifyDemoScope, type SessionScope } from "@/lib/auth/scope";
import { DemoAuthError } from "@/lib/auth/errors";
import type { ConvexGateway } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { RouteFailure } from "@/app/api/_lib/http";

/** What a route needs after the cookie is resolved. */
export interface OpenedSession {
  jar: DemoCookieJar;
  session: StoredDemoSession;
  scope: SessionScope;
  issued: IssuedDemoSession;
}

/**
 * Reads the cookie and checks it with Convex.
 *
 * @param gateway - Process gateway.
 * @returns The active session.
 * @throws DemoAuthError when the cookie is missing or the token hash fails.
 * Side effects: reads the request cookie and queries Convex.
 */
export async function requireSession(gateway: ConvexGateway): Promise<OpenedSession> {
  const raw = (await cookies()).get(DEMO_COOKIE_NAME)?.value;
  const jar = decodeDemoCookie(raw);
  const session = jar ? activeDemoSession(jar) : null;
  if (!jar || !session) throw new DemoAuthError("UNAUTHENTICATED", "Demo session is missing.");
  const scope = await verifyDemoScope(raw, async (presented) => {
    try {
      const read = await gateway.readSession(presented);
      return {
        sessionId: read.sessionId,
        personaId: read.personaId,
        snapshotVersion: read.snapshotVersion,
      };
    } catch (error) {
      if (error instanceof GatewayCallError && error.code === "UNAUTHENTICATED") {
        throw new DemoAuthError("UNAUTHENTICATED", "Session token is not valid.");
      }
      throw error;
    }
  });
  return {
    jar,
    session,
    scope,
    issued: adoptConvexSession({
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      personaId: scope.personaId,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }),
  };
}

/**
 * Creates, resumes, or resets the session for a persona.
 *
 * @param gateway - Process gateway.
 * @param personaId - `alex` or `jordan`.
 * @param reset - When true, the caller must already hold that persona's session.
 * @returns The jar to write back, and the scope.
 * @throws DemoAuthError when reset is asked for without a matching cookie.
 * @throws RouteFailure when Convex refuses the create or reset.
 * Side effects: may mint a Convex session or reset one.
 */
export async function openPersona(
  gateway: ConvexGateway,
  personaId: DemoPersonaId,
  reset: boolean,
): Promise<OpenedSession> {
  const raw = (await cookies()).get(DEMO_COOKIE_NAME)?.value;
  const existing = decodeDemoCookie(raw) ?? { active: personaId, sessions: {} };
  if (reset) {
    const current = existing.sessions[personaId];
    if (!current || existing.active !== personaId) {
      throw new DemoAuthError("UNAUTHENTICATED", "Reset requires the session being replaced.");
    }
    const read = await gateway.readSession(current);
    const resetResult = await gateway.resetSession(current, read.snapshotVersion);
    if (!resetResult.ok) throw new RouteFailure(resetResult.code, resetResult.message);
    const jar: DemoCookieJar = { ...existing, active: personaId };
    return pack(jar, current, resetResult.snapshotVersion, personaId, read.expiresAt);
  }
  const held = existing.sessions[personaId];
  if (held) {
    try {
      const read = await gateway.readSession(held);
      const jar: DemoCookieJar = { ...existing, active: personaId };
      return pack(jar, held, read.snapshotVersion, read.personaId, read.expiresAt);
    } catch (error) {
      if (!(error instanceof GatewayCallError) || error.code !== "UNAUTHENTICATED") throw error;
    }
  }
  const created = await gateway.createSession(personaId);
  if (!created.ok) throw new RouteFailure(created.code, created.message);
  const session = { sessionId: created.sessionId, sessionToken: created.sessionToken };
  const jar: DemoCookieJar = {
    active: personaId,
    sessions: { ...existing.sessions, [personaId]: session },
  };
  return pack(jar, session, created.snapshotVersion, created.personaId, created.expiresAt);
}

function pack(
  jar: DemoCookieJar,
  session: StoredDemoSession,
  snapshotVersion: number,
  personaId: DemoPersonaId,
  expiresAt: string,
): OpenedSession {
  return {
    jar,
    session,
    scope: { sessionId: session.sessionId, personaId, snapshotVersion },
    issued: adoptConvexSession({
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      personaId,
      expiresAt,
    }),
  };
}
