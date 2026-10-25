/**
 * @module
 * `POST /api/plan`.
 * Runs `optimizeFunding` and stores the plan. It does not move money.
 */
import { createPlanRequestSchema, createPlanResponseSchema } from "@/lib/contracts";
import { getGateway } from "@/app/api/_lib/gateway";
import {
  jsonError,
  jsonOk,
  newRequestId,
  readStressHeader,
  RouteFailure,
} from "@/app/api/_lib/http";
import { recomputePlan } from "@/app/api/_lib/planning";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Computes a funding plan for the cookie session. */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const stress = readStressHeader(request);
    const payload: unknown = await request.json();
    const parsed = createPlanRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const computed = await recomputePlan(gateway, opened.session, parsed.data, stress);
    const body = createPlanResponseSchema.parse({ ...computed, requestId });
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
