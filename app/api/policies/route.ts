/**
 * @module
 * `GET /api/policies` and `POST /api/policies`.
 * POST confirms a draft. It does not accept a free-text policy.
 */
import {
  assetPolicyMutationResponseSchema,
  listAssetPoliciesResponseSchema,
} from "@/lib/contracts";
import { confirmPolicyDraft, listPolicies } from "@/app/api/_lib/policies";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lists confirmed restrictions for the cookie session. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const listed = await listPolicies(gateway, opened.session);
    const body = listAssetPoliciesResponseSchema.parse({ ...listed, requestId });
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

/** Confirms one draft. The body is `{ draftId, expectedSnapshotVersion }`. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const confirmed = await confirmPolicyDraft(gateway, opened.session, payload);
    const body = assetPolicyMutationResponseSchema.parse({ ...confirmed, requestId });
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
