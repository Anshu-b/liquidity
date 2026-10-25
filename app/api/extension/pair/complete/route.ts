/**
 * @module
 * `POST /api/extension/pair/complete`.
 * Exchanges a single-use code for a purchase-impact token. The demo cookie is not required.
 */
import {
  extensionPairCompleteRequestSchema,
  extensionPairCompleteResponseSchema,
} from "@/lib/contracts";
import {
  extensionCorsHeaders,
  extensionOriginAllowed,
  withExtensionCors,
} from "@/app/api/_lib/extensionOrigin";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Answers a CORS preflight without reflecting an origin that is not allowlisted. */
export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: extensionCorsHeaders(request) });
}

/** Issues a read-only capability, or rejects a replay, an expiry, and a foreign origin. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const origin = request.headers.get("origin");
    if (!extensionOriginAllowed(origin)) {
      throw new RouteFailure("FORBIDDEN", "This extension origin is not allowed.");
    }
    const payload: unknown = await request.json();
    const parsed = extensionPairCompleteRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const completed = await gateway.completeExtensionPairing({
      code: parsed.data.code,
      extensionOrigin: origin,
    });
    if (!completed.ok) throw new RouteFailure(completed.code, completed.message);
    const body = extensionPairCompleteResponseSchema.parse({
      token: completed.token,
      expiresAt: completed.expiresAt,
      personaId: completed.personaId,
      scope: completed.scope,
      requestId,
    });
    return withExtensionCors(jsonOk(body), request);
  } catch (error) {
    return withExtensionCors(jsonError(error, requestId), request);
  }
}
