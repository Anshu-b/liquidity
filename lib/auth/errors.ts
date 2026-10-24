/**
 * @module
 * Auth failures that map onto the API error envelope.
 *
 * Messages are safe to show. They do not include the token or the hash.
 */
import type { ApiErrorCode } from "@/lib/contracts";

/** A session check failed. Route handlers turn this into `apiErrorBody`. */
export class DemoAuthError extends Error {
  readonly code: ApiErrorCode;

  /**
   * @param code - `UNAUTHENTICATED` for a missing or wrong token, `FORBIDDEN` when the persona does not match.
   * @param message - Safe explanation.
   */
  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "DemoAuthError";
    this.code = code;
  }
}
