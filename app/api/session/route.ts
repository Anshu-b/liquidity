/**
 * @module
 * `POST /api/session` and `GET /api/session`.
 * The token is set as an HttpOnly cookie. A response header carries it for the
 * live subscription. The JSON body does not.
 */
import {
  createSessionRequestSchema,
  createSessionResponseSchema,
  readSessionResponseSchema,
} from "@/lib/contracts";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { openPersona, requireSession } from "@/app/api/_lib/session";
import { RouteFailure } from "@/app/api/_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Creates or resumes a demo session. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const parsed = createSessionRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await openPersona(gateway, parsed.data.personaId, parsed.data.reset === true);
    const body = createSessionResponseSchema.parse({
      sessionId: opened.scope.sessionId,
      personaId: opened.scope.personaId,
      snapshotVersion: opened.scope.snapshotVersion,
      requestId,
    });
    return jsonOk(body, {
      jar: opened.jar,
      sessionId: opened.session.sessionId,
      sessionToken: opened.session.sessionToken,
      mode: gateway.mode,
      convexUrl: gateway.convexUrl,
    });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

/** Reads the active session. The token is not in the body. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const read = await gateway.readSession(opened.session);
    const body = readSessionResponseSchema.parse({
      sessionId: read.sessionId,
      personaId: read.personaId,
      expiresAt: read.expiresAt,
      requestId,
    });
    return jsonOk(body, {
      sessionId: opened.session.sessionId,
      sessionToken: opened.session.sessionToken,
      mode: gateway.mode,
      convexUrl: gateway.convexUrl,
    });
  } catch (error) {
    return jsonError(error, requestId);
  }
}
