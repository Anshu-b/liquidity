/**
 * @module
 * `POST /api/assistant`.
 * Evidence is `explanationFacts`. The answer is not parsed into a plan.
 */
import { assistantRequestSchema, assistantResponseSchema } from "@/lib/contracts";
import { explainStoredPlan } from "@/app/api/_lib/assistant";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Explains the stored plan. A fixture answer is not a completed sponsor run. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const parsed = assistantRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const explained = await explainStoredPlan({
      gateway,
      session: opened.session,
      message: parsed.data.message,
      ...(parsed.data.planId ? { planId: parsed.data.planId } : {}),
      expectedSnapshotVersion: parsed.data.expectedSnapshotVersion,
      httpRequestId: requestId,
    });
    const body = assistantResponseSchema.parse(explained);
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
