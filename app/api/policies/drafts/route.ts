/**
 * @module
 * `POST /api/policies/drafts`.
 * Creates a draft from a holding button or a sentence. It does not save a policy.
 */
import { assetPolicyDraftResponseSchema } from "@/lib/contracts";
import { createPolicyDraft } from "@/app/api/_lib/policies";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Stores an unconfirmed restriction. Save restriction is a separate request. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const draft = await createPolicyDraft(gateway, opened.session, payload);
    const body = assetPolicyDraftResponseSchema.parse(draft);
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
