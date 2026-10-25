/**
 * @module
 * `PATCH /api/policies/:policyId` and `DELETE /api/policies/:policyId`.
 * Delete is a soft disable. Both require the snapshot counter.
 */
import { assetPolicyMutationResponseSchema } from "@/lib/contracts";
import { patchPolicy, removePolicy } from "@/app/api/_lib/policies";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Applies a narrow update. A less restrictive change needs `confirmRelaxation`. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ policyId: string }> },
): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const { policyId } = await context.params;
    if (!policyId) throw new RouteFailure("INVALID_INPUT", "A policy id is required.");
    const payload: unknown = await request.json();
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const patched = await patchPolicy(gateway, opened.session, policyId, payload);
    const body = assetPolicyMutationResponseSchema.parse({ ...patched, requestId });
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

/** Soft-disables a policy when `confirmRemoval` is true. The row stays for the audit. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ policyId: string }> },
): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const { policyId } = await context.params;
    if (!policyId) throw new RouteFailure("INVALID_INPUT", "A policy id is required.");
    const payload: unknown = await request.json();
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const removed = await removePolicy(gateway, opened.session, policyId, payload);
    const body = assetPolicyMutationResponseSchema.parse({ ...removed, requestId });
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
