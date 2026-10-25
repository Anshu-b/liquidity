/**
 * @module
 * `POST /api/extension/pair/start`.
 * The demo cookie authorizes this. The response is a one-time code, not a bearer token.
 */
import { extensionPairStartResponseSchema } from "@/lib/contracts";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mints a pairing code for the active fictional workspace. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const started = await gateway.startExtensionPairing(opened.session);
    if (!started.ok) throw new RouteFailure(started.code, started.message);
    const body = extensionPairStartResponseSchema.parse({
      code: started.code,
      expiresAt: started.expiresAt,
      personaId: started.personaId,
      requestId,
    });
    return jsonOk(body);
  } catch (error) {
    return jsonError(error, requestId);
  }
}
