/**
 * @module
 * `POST /api/actions`.
 * Browser `execute` is 403. Approve does not post.
 */
import { workActionRequestSchema, workActionResponseSchema } from "@/lib/contracts";
import { performWorkAction } from "@/app/api/_lib/actions";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Records a user decision. Execution stays on the server and is refused here. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const parsed = workActionRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const result = await performWorkAction(gateway, opened.session, parsed.data);
    const body = workActionResponseSchema.parse({ ...result, requestId });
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
