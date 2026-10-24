/**
 * @module
 * HttpOnly demo cookie payload.
 *
 * The cookie stores the Convex session id and the token Convex returned once.
 * Both personas can sit in one cookie so switching Alex and Jordan does not
 * mint a second secret for the persona already open. The token is not a hash;
 * Convex holds the hash.
 */
import type { DemoPersonaId } from "@/lib/contracts";

/** One Convex session. `sessionToken` is the secret. Do not log the value. */
export interface StoredDemoSession {
  sessionId: string;
  sessionToken: string;
}

/**
 * Cookie body. `active` is the persona the next route call uses.
 * A persona id in a JSON request is not authorization; this cookie is.
 */
export interface DemoCookieJar {
  active: DemoPersonaId;
  sessions: Partial<Record<DemoPersonaId, StoredDemoSession>>;
}

/**
 * Encodes the jar for the `liquidity_demo` cookie.
 *
 * @param jar - Active persona and the sessions already issued.
 * @returns Base64url JSON. The caller sets HttpOnly.
 * Side effects: none.
 */
export function encodeDemoCookie(jar: DemoCookieJar): string {
  return Buffer.from(JSON.stringify(jar), "utf8").toString("base64url");
}

/**
 * Decodes a cookie value.
 *
 * @param value - Raw cookie, or undefined when the browser sent none.
 * @returns The jar, or null when the value is missing or not our shape.
 * Side effects: none. A null result is unauthenticated, not a guess about why.
 */
export function decodeDemoCookie(value: string | undefined): DemoCookieJar | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!isJar(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Reads the session the next request should use.
 *
 * @param jar - Decoded cookie.
 * @returns The active session, or null when that persona was never issued.
 * Side effects: none.
 */
export function activeDemoSession(jar: DemoCookieJar): StoredDemoSession | null {
  return jar.sessions[jar.active] ?? null;
}

function isJar(value: unknown): value is DemoCookieJar {
  if (typeof value !== "object" || value === null) return false;
  const record = value as { active?: unknown; sessions?: unknown };
  if (record.active !== "alex" && record.active !== "jordan") return false;
  if (typeof record.sessions !== "object" || record.sessions === null) return false;
  const sessions = record.sessions as Record<string, unknown>;
  for (const persona of ["alex", "jordan"] as const) {
    const row = sessions[persona];
    if (row === undefined) continue;
    if (!isSession(row)) return false;
  }
  return true;
}

function isSession(value: unknown): value is StoredDemoSession {
  if (typeof value !== "object" || value === null) return false;
  const row = value as { sessionId?: unknown; sessionToken?: unknown };
  return typeof row.sessionId === "string" && typeof row.sessionToken === "string";
}
