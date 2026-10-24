/**
 * @module
 * CREAO Developer Platform `/v2` settings.
 *
 * The base URL and the route family were read from
 * https://developer.creao.ai/docs on 2026-10-24. This module does not contain
 * a `/v1` URL. A failed `/v2` call is not retried against another version.
 */
import { sanitizeBaseUrl } from "@/lib/providers/http";
import { readCredential } from "@/lib/providers/mode";

/** Hosted Developer Platform origin. Routes are `/v2/...` on this origin. */
export const DEFAULT_CREAO_BASE_URL = "https://developer.creao.ai";

/**
 * Recovery Investigator the product calls when `CREAO_AGENT_ID` is unset.
 * This is an agent id, not a credential.
 */
export const DEFAULT_CREAO_AGENT_ID = "dddee649-9517-4da1-9f1b-86acefb366b3";

/** Per-attempt ceiling. The HTTP helper also caps the whole call at 8 seconds. */
export const CREAO_ATTEMPT_TIMEOUT_MS = 8_000;

/** Resolved CREAO settings. */
export interface CreaoConfig {
  baseUrl: string;
  apiKey: string | null;
  agentId: string;
}

/**
 * @param env - Environment map.
 * @returns The `/v2` origin, project key, and hosted agent id.
 * Side effects: none.
 */
export function readCreaoConfig(env: Record<string, string | undefined>): CreaoConfig {
  return {
    baseUrl: originOf(
      sanitizeBaseUrl(readCredential(env, "CREAO_API_BASE_URL"), DEFAULT_CREAO_BASE_URL),
    ),
    apiKey: readCredential(env, "CREAO_API_KEY"),
    agentId: readCredential(env, "CREAO_AGENT_ID") ?? DEFAULT_CREAO_AGENT_ID,
  };
}

/**
 * Keeps the origin so a base URL that already contains `/v1` cannot be joined
 * onto `/v2`.
 *
 * @param baseUrl - Sanitized http(s) URL.
 * @returns `origin` only.
 * Side effects: none.
 */
function originOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return DEFAULT_CREAO_BASE_URL;
  }
}
