/**
 * @module
 * `POST /api/scenario-preview`.
 * Dry-run for the scenario lab. The session cookie is the scope. Nothing is stored.
 */
import { previewSession } from "@/app/api/_lib/scenarioPreview";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns a baseline, disrupted, and optimized forecast for a draft change. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const payload: unknown = await request.json();
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const body = await previewSession(gateway, opened.session, payload, requestId);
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
