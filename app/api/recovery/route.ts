/**
 * @module
 * `POST /api/recovery` and `GET /api/recovery`.
 * Start returns immediately. The background poll is scheduled with `after()`
 * and a later GET can finish the run without it.
 */
import {
  recoveryStatusQuerySchema,
  recoveryStatusResponseSchema,
  startRecoveryRequestSchema,
  startRecoveryResponseSchema,
} from "@/lib/contracts";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { beginRecovery, readRecovery } from "@/app/api/_lib/recovery";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Builds an incident packet and starts CREAO without blocking on the budget. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const payload: unknown = await request.json();
    const parsed = startRecoveryRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const started = await beginRecovery({
      gateway,
      session: opened.session,
      workItemId: parsed.data.workItemId,
      expectedSnapshotVersion: parsed.data.expectedSnapshotVersion,
      httpRequestId: requestId,
    });
    const body = startRecoveryResponseSchema.parse(started);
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

/** Returns the handle. A fixture or a moved snapshot is not a finished run. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const url = new URL(request.url);
    const parsed = recoveryStatusQuerySchema.safeParse({
      recoveryRunId: url.searchParams.get("recoveryRunId"),
    });
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const status = await readRecovery({
      session: opened.session,
      recoveryRunId: parsed.data.recoveryRunId,
      requestId,
      gateway,
    });
    const body = recoveryStatusResponseSchema.parse(status);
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
