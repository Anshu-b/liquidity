/**
 * @module
 * Nessie sandbox settings. The default base URL is the host that answered
 * on 2026-10-24. The API key is a query parameter named `key`.
 */
import { NESSIE_ATTEMPT_TIMEOUT_MS } from "@/lib/contracts";
import { sanitizeBaseUrl } from "@/lib/providers/http";
import { readCredential } from "@/lib/providers/mode";

/** Documented sandbox origin. HTTPS. The docs site is a different host. */
export const DEFAULT_NESSIE_BASE_URL = "https://api.nessieisreal.com";

/**
 * Per-attempt ceiling from the contract, already under the 8 second demo cap.
 * The HTTP helper also stops the whole operation at 8 seconds.
 */
export const NESSIE_TIMEOUT_MS = NESSIE_ATTEMPT_TIMEOUT_MS;

/** Resolved Nessie settings. The key is absent in fixture mode. */
export interface NessieConfig {
  baseUrl: string;
  apiKey: string | null;
  testCustomerId: string | null;
}

/**
 * @param env - Environment map.
 * @returns The base URL, key, and optional sandbox customer id.
 * Side effects: none.
 */
export function readNessieConfig(env: Record<string, string | undefined>): NessieConfig {
  return {
    baseUrl: sanitizeBaseUrl(readCredential(env, "NESSIE_BASE_URL"), DEFAULT_NESSIE_BASE_URL),
    apiKey: readCredential(env, "NESSIE_API_KEY"),
    testCustomerId: readCredential(env, "NESSIE_TEST_CUSTOMER_ID"),
  };
}

/**
 * Builds a sandbox URL and attaches the key as `key`.
 *
 * @param baseUrl - Origin plus optional path, without a query.
 * @param path - Absolute path such as `/accounts`.
 * @param apiKey - Sandbox key. It is placed only in the query string.
 * @returns The request URL.
 * Side effects: none.
 */
export function nessieUrl(baseUrl: string, path: string, apiKey: string): string {
  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  url.searchParams.set("key", apiKey);
  return url.toString();
}
