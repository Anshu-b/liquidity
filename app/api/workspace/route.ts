/**
 * @module
 * `GET /api/workspace`.
 * The persona comes from the cookie. A query-string persona id is ignored.
 */
import { workspaceSnapshotSchema } from "@/lib/contracts";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { workspaceProviderStatuses } from "@/app/api/_lib/providerStatus";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns the session's workspace. Scenario events stay on the server. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const workspace = await gateway.getWorkspace(opened.session);
    const body = workspaceSnapshotSchema.parse({
      ...workspace.snapshot,
      providerStatuses: await workspaceProviderStatuses(workspace.snapshot.providerStatuses),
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
