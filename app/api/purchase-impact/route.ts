/**
 * @module
 * `POST /api/purchase-impact`.
 *
 * Authorized by the demo cookie or by a purchase-impact capability. The handler
 * validates the draft and does not invent a forecast.
 *
 * TODO(X5): When `evaluateScenarioImpact` is exported from `@/lib/finance` and
 * `docs/scenario-evaluator.md` describes its arguments, call it here and return
 * `purchaseImpactResultSchema`. Until that wiring exists this route is 501.
 */
import { purchaseImpactRequestSchema } from "@/lib/contracts";
import { readExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { extensionCorsHeaders, extensionOriginAllowed, withExtensionCors } from "@/app/api/_lib/extensionOrigin";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Answers a CORS preflight without reflecting an origin that is not allowlisted. */
export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: extensionCorsHeaders(request) });
}

/**
 * Accepts a reviewed purchase and refuses to fabricate the impact.
 * A valid caller still receives `501 NOT_IMPLEMENTED` in this build.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const gateway = await getGateway();
    await authorizePurchaseImpact(request, gateway);
    const payload: unknown = await request.json();
    const parsed = purchaseImpactRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    const finance = (await import("@/lib/finance")) as { evaluateScenarioImpact?: unknown };
    if (typeof finance.evaluateScenarioImpact !== "function") {
      throw new RouteFailure(
        "NOT_IMPLEMENTED",
        "Purchase impact is waiting on the scenario evaluator. No preview was invented.",
      );
    }
    // The export exists, but this phase does not call it. A wrong call could
    // look like a real forecast. X5 replaces this throw.
    void parsed.data;
    throw new RouteFailure(
      "NOT_IMPLEMENTED",
      "Purchase impact wiring is not enabled in this build. No preview was invented.",
    );
  } catch (error) {
    return withExtensionCors(jsonError(error, requestId), request);
  }
}

/**
 * Accepts the demo cookie or a scoped extension token.
 *
 * @param request - Incoming request. A bearer token does not fall through to the cookie.
 * @param gateway - Process gateway. The capability read does not change the workspace.
 * @returns Nothing. The caller is authenticated when this returns.
 * @throws RouteFailure `UNAUTHENTICATED` or `FORBIDDEN` when the caller is not allowed.
 * Side effects: a session or capability read.
 */
async function authorizePurchaseImpact(
  request: Request,
  gateway: Awaited<ReturnType<typeof getGateway>>,
): Promise<void> {
  const header = request.headers.get("authorization");
  if (header && /^\s*Bearer\s+\S+/i.test(header)) {
    const token = readExtensionBearer(request);
    if (!token) throw new RouteFailure("UNAUTHENTICATED", "Extension capability is not valid.");
    const origin = request.headers.get("origin");
    if (!extensionOriginAllowed(origin)) {
      throw new RouteFailure("FORBIDDEN", "This extension origin is not allowed.");
    }
    const capability = await gateway.readExtensionCapability({ token, extensionOrigin: origin });
    if (!capability.ok) throw new RouteFailure(capability.code, capability.message);
    return;
  }
  await requireSession(gateway);
}
