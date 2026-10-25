/**
 * @module
 * `POST /api/purchase-impact`.
 *
 * Authorized by the demo cookie or by a purchase-impact capability. The handler
 * validates the draft, runs `evaluateScenarioImpact`, and returns
 * `PurchaseImpactResult`. It does not store a plan, inject an event, or call a provider.
 */
import { purchaseImpactRequestSchema } from "@/lib/contracts";
import type { GatewayWorkspace } from "@/lib/api/gateway";
import { readExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { extensionCorsHeaders, extensionOriginAllowed, withExtensionCors } from "@/app/api/_lib/extensionOrigin";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { runPurchaseImpact, takePurchaseImpactSlot } from "@/app/api/_lib/purchaseImpact";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Answers a CORS preflight without reflecting an origin that is not allowlisted. */
export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: extensionCorsHeaders(request) });
}

/**
 * Returns a hypothetical purchase preview for the caller's current workspace.
 * A bearer token does not fall through to the demo cookie.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const gateway = await getGateway();
    const caller = await authorizePurchaseImpact(request, gateway);
    const payload: unknown = await request.json();
    const parsed = purchaseImpactRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
    }
    takePurchaseImpactSlot(caller.sessionId, Date.now());
    const workspace = await caller.load();
    const body = runPurchaseImpact(workspace, parsed.data, requestId);
    return withExtensionCors(jsonOk(body), request);
  } catch (error) {
    return withExtensionCors(jsonError(error, requestId), request);
  }
}

interface PurchaseCaller {
  sessionId: string;
  load: () => Promise<GatewayWorkspace>;
}

/**
 * Accepts the demo cookie or a scoped extension token.
 *
 * @param request - Incoming request. A bearer token does not fall through to the cookie.
 * @param gateway - Process gateway. The capability read does not change the workspace.
 * @returns The session id and a read of that session's workspace.
 * @throws RouteFailure `UNAUTHENTICATED` or `FORBIDDEN` when the caller is not allowed.
 * Side effects: a session or capability read.
 */
async function authorizePurchaseImpact(
  request: Request,
  gateway: Awaited<ReturnType<typeof getGateway>>,
): Promise<PurchaseCaller> {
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
    return {
      sessionId: capability.sessionId,
      load: async () => {
        const read = await gateway.readPurchaseImpactWorkspace({ token, extensionOrigin: origin });
        if (!read.ok) throw new RouteFailure(read.code, read.message);
        return read.workspace;
      },
    };
  }
  const opened = await requireSession(gateway);
  return {
    sessionId: opened.session.sessionId,
    load: () => gateway.getWorkspace(opened.session),
  };
}
