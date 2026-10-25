/**
 * @module
 * `POST /api/scenarios`.
 * Records the event and bumps the counter. The finance engine runs on the next plan call.
 */
import { injectScenarioRequestSchema, injectScenarioResponseSchema } from "@/lib/contracts";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Injects one scenario event for the cookie session. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const parsed = injectScenarioRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const result = await gateway.injectScenario(
      opened.session,
      parsed.data.expectedSnapshotVersion,
      parsed.data.event,
    );
    if (!result.ok) throw new RouteFailure(result.code, result.message);
    // The mutation also returns `ok` and `auditEventId`. The HTTP schema is strict
    // and does not include them, so only the published fields are copied.
    const body = injectScenarioResponseSchema.parse({
      snapshotVersion: result.snapshotVersion,
      insertedEventId: result.insertedEventId,
      invalidatedPlanIds: result.invalidatedPlanIds,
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
