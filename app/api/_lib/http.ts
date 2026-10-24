/**
 * @module
 * HTTP helpers for route handlers.
 * Errors use the contract envelope. The session token is a response header, not a JSON field.
 */
import { NextResponse } from "next/server";
import { apiErrorBody, httpStatusForError, type ApiErrorCode } from "@/lib/contracts";
import { DEMO_COOKIE_NAME, DEMO_SESSION_TTL_MS } from "@/lib/auth/demoSession";
import { encodeDemoCookie, type DemoCookieJar } from "@/lib/auth/cookie";
import { DemoAuthError } from "@/lib/auth/errors";
import { GatewayCallError, type GatewayMode } from "@/lib/api/gateway";

/** Failure a route handler raises on purpose. */
export class RouteFailure extends Error {
  readonly code: ApiErrorCode;

  /**
   * @param code - API error code. Determines the HTTP status.
   * @param message - Safe sentence.
   */
  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "RouteFailure";
    this.code = code;
  }
}

/**
 * Builds a request id.
 *
 * @returns A `req_` prefixed id, 8–200 characters, with no secret material.
 * Side effects: reads a UUID.
 */
export function newRequestId(): string {
  return `req_${crypto.randomUUID().replaceAll("-", "")}`;
}

/**
 * JSON success. Optionally sets the demo cookie and the subscription headers.
 *
 * @param body - Contract success body. Must already include `requestId`.
 * @param extra - Cookie and live-mode headers. The token is not copied into `body`.
 * @returns The response.
 * Side effects: none beyond constructing the response.
 */
export function jsonOk(
  body: unknown,
  extra?: {
    jar?: DemoCookieJar;
    sessionToken?: string;
    sessionId?: string;
    mode?: GatewayMode;
    convexUrl?: string | null;
  },
): NextResponse {
  const response = NextResponse.json(body);
  if (extra?.jar) {
    response.cookies.set(DEMO_COOKIE_NAME, encodeDemoCookie(extra.jar), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(DEMO_SESSION_TTL_MS / 1000),
    });
  }
  if (extra?.sessionId && extra.sessionToken) {
    response.headers.set("x-demo-session-id", extra.sessionId);
    response.headers.set("x-demo-session-token", extra.sessionToken);
  }
  if (extra?.mode) {
    response.headers.set("x-liquidity-live", extra.mode === "convex-http" ? "convex" : "memory");
    if (extra.mode === "convex-http" && extra.convexUrl) {
      response.headers.set("x-liquidity-convex-url", extra.convexUrl);
    }
  }
  return response;
}

/**
 * Maps a thrown error onto the contract envelope.
 *
 * @param error - Anything a handler threw.
 * @param requestId - Id for this HTTP request.
 * @returns The error response. The body does not include a stack or a token.
 * Side effects: logs the error name only.
 */
export function jsonError(error: unknown, requestId: string): NextResponse {
  const known = knownError(error);
  if (!known) {
    console.error("route_failed", error instanceof Error ? error.name : "unknown");
  }
  const code = known?.code ?? "PROVIDER_UNAVAILABLE";
  const message = known?.message ?? "The demo service could not complete that request.";
  return NextResponse.json(apiErrorBody(code, message, requestId), {
    status: httpStatusForError(code),
  });
}

function knownError(error: unknown): { code: ApiErrorCode; message: string } | null {
  if (
    error instanceof DemoAuthError ||
    error instanceof RouteFailure ||
    error instanceof GatewayCallError
  ) {
    return { code: error.code, message: error.message };
  }
  return null;
}

/**
 * Reads the stress header.
 *
 * @param request - Incoming request.
 * @returns `0`, `0.25`, or null when the header is absent.
 * @throws RouteFailure `INVALID_INPUT` when the header is some other value.
 * Side effects: none.
 */
export function readStressHeader(request: Request): 0 | 0.25 | null {
  const raw = request.headers.get("x-liquidity-stress");
  if (raw === null || raw === "") return null;
  if (raw === "0") return 0;
  if (raw === "0.25") return 0.25;
  throw new RouteFailure("INVALID_INPUT", "Stress header must be 0 or 0.25.");
}
