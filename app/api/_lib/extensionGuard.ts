/**
 * @module
 * Keeps an extension bearer token off every route except purchase impact and disconnect.
 */
import { RouteFailure } from "@/app/api/_lib/http";

/**
 * Reads a purchase-impact bearer token.
 *
 * @param request - Incoming request. The header is not logged.
 * @returns 64 lowercase hex characters, or null when the header is missing or not that shape.
 * Side effects: none.
 */
export function readExtensionBearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+([a-fA-F0-9]{64})\s*$/.exec(header);
  return match?.[1]?.toLowerCase() ?? null;
}

/**
 * Rejects any bearer token on a route the extension must not call.
 *
 * @param request - Incoming request.
 * @returns Nothing when the caller is using the demo cookie and no bearer token.
 * @throws RouteFailure `FORBIDDEN` when an `Authorization: Bearer` header is present.
 * The token is not looked up and is not echoed.
 * Side effects: none.
 */
export function rejectScopedExtensionBearer(request: Request): void {
  const header = request.headers.get("authorization");
  if (header && /^\s*Bearer\s+\S+/i.test(header)) {
    throw new RouteFailure("FORBIDDEN", "This extension capability cannot call this route.");
  }
}
