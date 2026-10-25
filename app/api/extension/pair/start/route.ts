/**
 * @module
 * `POST /api/extension/pair/start`.
 * The demo cookie authorizes this. The response is a one-time code, not a bearer token.
 */
import { extensionPairStartResponseSchema } from "@/lib/contracts";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { openPersona, requireSession } from "@/app/api/_lib/session";
import {
  pairingWorkspaceForScreen,
  parsePairingScreen,
  type PairingScreen,
} from "@/lib/extension/pairingScreen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mints a pairing code.
 * `{ screen }` opens that screen's seeded workspace first. A body with no `screen` uses the cookie.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const screen = await readPairingScreen(request);
    const gateway = await getGateway();
    const opened = screen
      ? await openPersona(gateway, pairingWorkspaceForScreen(screen).personaId, false)
      : await requireSession(gateway);
    const started = await gateway.startExtensionPairing(opened.session);
    if (!started.ok) throw new RouteFailure(started.code, started.message);
    const body = extensionPairStartResponseSchema.parse({
      code: started.code,
      expiresAt: started.expiresAt,
      personaId: started.personaId,
      requestId,
    });
    return jsonOk(
      body,
      screen
        ? {
            jar: opened.jar,
            sessionId: opened.session.sessionId,
            sessionToken: opened.session.sessionToken,
            mode: gateway.mode,
            convexUrl: gateway.convexUrl,
          }
        : undefined,
    );
  } catch (error) {
    return jsonError(error, requestId);
  }
}

/**
 * Reads an optional screen from the JSON body.
 *
 * @param request - The pairing start request. `{}` means "use the cookie".
 * @returns The screen, or null when the body does not name one.
 * @throws RouteFailure `INVALID_INPUT` when the body is not JSON or `screen` is unknown.
 * Side effects: consumes the body.
 */
async function readPairingScreen(request: Request): Promise<PairingScreen | null> {
  const text = await request.text();
  if (text.trim() === "") return null;
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  if (!Object.prototype.hasOwnProperty.call(payload, "screen")) return null;
  const screen = parsePairingScreen((payload as { screen: unknown }).screen);
  if (!screen) throw new RouteFailure("INVALID_INPUT", "The pairing screen is not recognized.");
  return screen;
}
