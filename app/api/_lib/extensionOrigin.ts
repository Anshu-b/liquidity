/**
 * @module
 * Extension origin allowlist.
 *
 * `LIQUIDITY_EXTENSION_ORIGINS` is a comma-separated list of `chrome-extension://`
 * origins. An empty list allows nobody. A wildcard is ignored, never echoed.
 */
import { NextResponse } from "next/server";

const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;

/**
 * Reads the allowlist.
 *
 * @returns Origins that are exactly `chrome-extension://` plus 32 characters from `a` to `p`.
 * Entries containing `*` are dropped.
 * Side effects: reads `LIQUIDITY_EXTENSION_ORIGINS`.
 */
export function allowedExtensionOrigins(): readonly string[] {
  const raw = process.env.LIQUIDITY_EXTENSION_ORIGINS ?? "";
  const origins: string[] = [];
  for (const part of raw.split(",")) {
    const origin = part.trim();
    if (!origin || origin.includes("*")) continue;
    if (!EXTENSION_ORIGIN.test(origin)) continue;
    origins.push(origin);
  }
  return origins;
}

/**
 * True when the request Origin is on the allowlist.
 *
 * @param origin - The `Origin` header, or null when the caller sent none.
 * @returns True only for an exact allowlist match. False is not a guess about why.
 * Side effects: reads the allowlist.
 */
export function extensionOriginAllowed(origin: string | null): origin is string {
  if (!origin) return false;
  return allowedExtensionOrigins().includes(origin);
}

/**
 * CORS headers for one allowlisted extension origin.
 *
 * @param request - Incoming request. The origin is echoed only when it is allowlisted.
 * @returns Headers. `Access-Control-Allow-Origin` is absent when the origin is not allowlisted, and is never `*`.
 * Side effects: none beyond reading the allowlist.
 */
export function extensionCorsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  if (!extensionOriginAllowed(origin)) return headers;
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Max-Age", "600");
  return headers;
}

/**
 * Copies extension CORS headers onto a response.
 *
 * @param response - JSON response already built.
 * @param request - The request whose origin may be echoed.
 * @returns The same response.
 * Side effects: sets headers on `response`.
 */
export function withExtensionCors(response: NextResponse, request: Request): NextResponse {
  extensionCorsHeaders(request).forEach((value, key) => {
    response.headers.set(key, value);
  });
  return response;
}
