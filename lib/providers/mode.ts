/**
 * @module
 * Chooses the live sponsor client or the offline fixture for one provider.
 */

/** Which implementation a factory returns. */
export type ProviderMode = "live" | "fixture";

/** Result of reading `LIQUIDITY_PROVIDER_MODE` and one credential. */
export interface ModeSelection {
  mode: ProviderMode;
  /** Present when the selection is fixture for a reason other than an explicit fixture mode. */
  reason?: string;
}

/**
 * Reads one environment variable and treats blank strings as missing.
 *
 * @param env - Environment map. Values are not logged.
 * @param name - Variable name, such as `NESSIE_API_KEY`.
 * @returns The trimmed value, or null when it is missing.
 * Side effects: none.
 */
export function readCredential(
  env: Record<string, string | undefined>,
  name: string,
): string | null {
  const value = env[name];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Selects live or fixture.
 *
 * An explicit `fixture` never calls the network. An explicit `live` without a
 * key falls back to fixture. An empty mode uses live only when the key is set.
 *
 * @param env - Environment map.
 * @param credential - Trimmed key for this provider, or null.
 * @returns The mode and, for a fallback, a reason that contains no secret.
 * Side effects: none.
 */
export function selectProviderMode(
  env: Record<string, string | undefined>,
  credential: string | null,
): ModeSelection {
  const raw = env.LIQUIDITY_PROVIDER_MODE?.trim().toLowerCase() ?? "";
  const hasKey = credential !== null && credential.length > 0;
  if (raw === "fixture") return { mode: "fixture" };
  if (raw === "live") {
    if (!hasKey) {
      return { mode: "fixture", reason: "live mode was requested and the API key is missing" };
    }
    return { mode: "live" };
  }
  if (raw.length > 0) {
    return { mode: "fixture", reason: "LIQUIDITY_PROVIDER_MODE is unrecognized; using fixture" };
  }
  if (!hasKey) return { mode: "fixture", reason: "API key is missing" };
  return { mode: "live" };
}
