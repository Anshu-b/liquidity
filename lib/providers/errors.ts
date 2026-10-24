/**
 * @module
 * Errors adapters throw when a call cannot return a contract result.
 * Messages stay free of keys, cookies, and raw provider bodies.
 */

/** A sponsor call failed, timed out, or returned a body that is not JSON. */
export class ProviderHttpError extends Error {
  readonly name = "ProviderHttpError";

  /**
   * @param provider - Adapter name, such as `nessie`.
   * @param status - HTTP status, or null when no response arrived.
   * @param retryable - True when one more attempt is allowed by the caller's policy.
   * @param kind - Distinguishes a timeout from a dropped connection or an HTTP error.
   */
  constructor(
    readonly provider: string,
    readonly status: number | null,
    readonly retryable: boolean,
    readonly kind: "timeout" | "network" | "http" | "invalid_json" = "http",
  ) {
    super(
      `${provider} request failed (${kind}${status === null ? "" : ` ${status}`}). No response body is included.`,
    );
  }
}

/** The id is not in the fixture catalog and the sponsor did not return it. */
export class ProviderNotFoundError extends Error {
  readonly name = "ProviderNotFoundError";
  readonly code = "NOT_FOUND" as const;

  /**
   * @param provider - Adapter name.
   * @param message - Safe explanation. Do not include a secret.
   */
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Optional adapter that this build does not call.
 * The operation throws so a missing score, price, or index is not invented.
 */
export class ProviderCutError extends Error {
  readonly name = "ProviderCutError";
  readonly code = "NOT_CONFIGURED" as const;

  /**
   * @param provider - `crs`, `market`, or `fhfa`.
   * @param message - Why the operation is refused.
   */
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(message);
  }
}
