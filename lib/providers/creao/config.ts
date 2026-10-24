/**
 * @module
 * CREAO app-trigger settings.
 *
 * A live probe on 2026-10-24 showed the owner's key is an app-scoped `capi_`
 * trigger key. `developer.creao.ai` `/v1` and `/v2` return 401 for that key.
 * The working base is `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`.
 */
import { sanitizeBaseUrl } from "@/lib/providers/http";
import { readCredential } from "@/lib/providers/mode";

/** App host. Routes are `/api/v1/apps/{id}/...` on this origin. */
export const DEFAULT_CREAO_BASE_URL = "https://agent.creao.ai";

/** Per-attempt ceiling. The HTTP helper also caps the whole call at 8 seconds. */
export const CREAO_ATTEMPT_TIMEOUT_MS = 8_000;

/** Resolved CREAO settings. `appBaseUrl` is null until `CREAO_AGENT_ID` is set. */
export interface CreaoConfig {
  appBaseUrl: string | null;
  apiKey: string | null;
  agentId: string | null;
}

/**
 * @param env - Environment map.
 * @returns The app base URL, trigger key, and agent id. A missing id does not invent one.
 * Side effects: none.
 */
export function readCreaoConfig(env: Record<string, string | undefined>): CreaoConfig {
  const agentId = readCredential(env, "CREAO_AGENT_ID");
  const configured = readCredential(env, "CREAO_API_BASE_URL");
  return {
    appBaseUrl: agentId ? creaoAppBaseUrl(configured, agentId) : null,
    apiKey: readCredential(env, "CREAO_API_KEY"),
    agentId,
  };
}

/**
 * Builds `https://agent.creao.ai/api/v1/apps/{agentId}`.
 *
 * A `CREAO_API_BASE_URL` that already ends in `/api/v1/apps/{id}` is used as-is.
 * Any other http(s) URL contributes its origin only, so a `/v1` or `/v2` path
 * cannot be joined onto the app routes.
 *
 * @param configuredBase - Optional override. Null uses `DEFAULT_CREAO_BASE_URL`.
 * @param agentId - App id from `CREAO_AGENT_ID`.
 * @returns The app base, without a trailing slash.
 * Side effects: none.
 */
export function creaoAppBaseUrl(configuredBase: string | null, agentId: string): string {
  const sanitized = sanitizeBaseUrl(configuredBase, DEFAULT_CREAO_BASE_URL);
  const url = new URL(sanitized);
  if (/^\/api\/v1\/apps\/[^/]+$/.test(url.pathname)) return sanitized;
  return `${url.origin}/api/v1/apps/${encodeURIComponent(agentId)}`;
}
