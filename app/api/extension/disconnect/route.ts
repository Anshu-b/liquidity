/**
 * @module
 * `POST /api/extension/disconnect`.
 * Revokes the bearer capability. A second call does not create a financial row.
 */
import { extensionDisconnectResponseSchema } from "@/lib/contracts";
import { readExtensionBearer } from "@/app/api/_lib/extensionGuard";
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

/** Revokes the capability presented by the extension. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const origin = request.headers.get("origin");
    if (!extensionOriginAllowed(origin)) {
      throw new RouteFailure("FORBIDDEN", "This extension origin is not allowed.");
    }
    const token = readExtensionBearer(request);
    if (!token) throw new RouteFailure("UNAUTHENTICATED", "Extension capability is not valid.");
    const gateway = await getGateway();
    const revoked = await gateway.revokeExtensionCapability({ token, extensionOrigin: origin });
    if (!revoked.ok) throw new RouteFailure(revoked.code, revoked.message);
    const body = extensionDisconnectResponseSchema.parse({ revoked: revoked.revoked, requestId });
    return withExtensionCors(jsonOk(body), request);
  } catch (error) {
    return withExtensionCors(jsonError(error, requestId), request);
  }
}
