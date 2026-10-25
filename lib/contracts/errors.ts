/**
 * @module
 * API error envelope.
 *
 * Every error response is `{ error: { code, message, retryable }, requestId }`.
 * Messages are safe to show in the UI. They must not include secrets, raw
 * financial documents, stack traces, or provider payloads.
 *
 * HTTP mapping:
 * - `INVALID_INPUT` → 400
 * - `UNAUTHENTICATED` → 401
 * - `FORBIDDEN` → 403, including a browser-origin `execute`
 * - `POLICY_ASSET_PROTECTED` → 403
 * - `POLICY_MIN_HOLDING` → 403
 * - `POLICY_CONFIRMATION_REQUIRED` → 403
 * - `POLICY_AMBIGUOUS_ASSET` → 400
 * - `STALE_VERSION` → 409
 * - `STALE_SNAPSHOT` → 409
 * - `MARKET_DATA_STALE` → 409
 * - `LIQUIDATION_INSUFFICIENT_FUNDS` → 400
 * - `RATE_LIMITED` → 429
 * - `PROVIDER_FAILED` → 502
 * - `MARKET_DATA_UNAVAILABLE` → 503
 * - `PROVIDER_UNAVAILABLE` → 503
 * - `NOT_IMPLEMENTED` → 501, including purchase impact before the evaluator is wired
 */
import { z } from "zod";

export const API_ERROR_HTTP_STATUS = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  POLICY_ASSET_PROTECTED: 403,
  POLICY_MIN_HOLDING: 403,
  POLICY_CONFIRMATION_REQUIRED: 403,
  POLICY_AMBIGUOUS_ASSET: 400,
  STALE_VERSION: 409,
  STALE_SNAPSHOT: 409,
  MARKET_DATA_STALE: 409,
  LIQUIDATION_INSUFFICIENT_FUNDS: 400,
  RATE_LIMITED: 429,
  PROVIDER_FAILED: 502,
  MARKET_DATA_UNAVAILABLE: 503,
  PROVIDER_UNAVAILABLE: 503,
  NOT_IMPLEMENTED: 501,
} as const;

/** Stable error code returned to the browser. */
export type ApiErrorCode = keyof typeof API_ERROR_HTTP_STATUS;

export const apiErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "POLICY_ASSET_PROTECTED",
  "POLICY_MIN_HOLDING",
  "POLICY_CONFIRMATION_REQUIRED",
  "POLICY_AMBIGUOUS_ASSET",
  "STALE_VERSION",
  "STALE_SNAPSHOT",
  "MARKET_DATA_STALE",
  "LIQUIDATION_INSUFFICIENT_FUNDS",
  "RATE_LIMITED",
  "PROVIDER_FAILED",
  "MARKET_DATA_UNAVAILABLE",
  "PROVIDER_UNAVAILABLE",
  "NOT_IMPLEMENTED",
]);

/** Body of a failed API response. `requestId` matches the request that failed. */
export const apiErrorBodySchema = z
  .object({
    error: z
      .object({
        code: apiErrorCodeSchema,
        message: z.string().min(1),
        retryable: z.boolean(),
      })
      .strict(),
    requestId: z.string().min(1),
  })
  .strict();

/** See `apiErrorBodySchema`. */
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

const SECRET_LEAK = /(api[_-]?key|secret|bearer\s+|sk-ant-|BEGIN [A-Z ]*PRIVATE|CONVEX_DEPLOY)/i;

/**
 * Builds an error body and picks `retryable` from the code.
 *
 * @param code - Stable error code. Determines the HTTP status via `API_ERROR_HTTP_STATUS`.
 * @param message - Safe human-readable explanation.
 * @param requestId - Id of this request. Not a provider credential.
 * @returns The JSON body route handlers should return.
 * @throws If `message` looks like it contains a secret.
 * Side effects: none.
 */
export function apiErrorBody(code: ApiErrorCode, message: string, requestId: string): ApiErrorBody {
  if (SECRET_LEAK.test(message) || SECRET_LEAK.test(requestId)) {
    throw new Error("Refusing to build an API error that looks like it contains a secret.");
  }
  const retryable =
    code === "STALE_VERSION" ||
    code === "STALE_SNAPSHOT" ||
    code === "MARKET_DATA_STALE" ||
    code === "MARKET_DATA_UNAVAILABLE" ||
    code === "RATE_LIMITED" ||
    code === "PROVIDER_FAILED" ||
    code === "PROVIDER_UNAVAILABLE";
  return { error: { code, message, retryable }, requestId };
}

/**
 * HTTP status for an error code.
 *
 * @param code - Error code.
 * @returns The status from the plan's API table.
 * Side effects: none.
 */
export function httpStatusForError(code: ApiErrorCode): number {
  return API_ERROR_HTTP_STATUS[code];
}
