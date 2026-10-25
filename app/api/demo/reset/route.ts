/**
 * @module
 * `POST /api/demo/reset`.
 * Returns the demo to the seeded start. Memory mode discards the process backend.
 * A Convex deployment resets the cookie sessions and does not delete other people's rows.
 */
import { cookies } from "next/headers";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { discardProcessGateway, getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { discardSharedMemory } from "@/app/api/_lib/memoryGateway";
import { DEMO_COOKIE_NAME } from "@/lib/auth/demoSession";
import { decodeDemoCookie } from "@/lib/auth/cookie";
import type { DemoPersonaId } from "@/lib/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PERSONAS: DemoPersonaId[] = ["alex", "jordan"];

/**
 * Resets the running demo.
 *
 * @returns `{ applied, mode, detail, requestId }`. `applied` is false when a
 *   Convex deployment has no demo cookie to reset.
 * Side effects: memory mode drops every in-memory session. HTTP mode resets
 *   each persona in the cookie jar.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const gateway = await getGateway();
    if (gateway.mode === "memory") {
      discardSharedMemory();
      discardProcessGateway();
      return jsonOk(
        {
          applied: true,
          mode: "memory",
          detail: "In-memory sessions were discarded. Reload /demo to open a seeded session.",
          requestId,
        },
        { mode: "memory", convexUrl: null },
      );
    }
    const raw = (await cookies()).get(DEMO_COOKIE_NAME)?.value;
    const jar = decodeDemoCookie(raw);
    if (!jar) {
      return jsonOk(
        {
          applied: false,
          mode: "convex-http",
          detail:
            "No demo cookie on this call. Open /demo in the browser and use Reset profile, or send the cookie with this request.",
          requestId,
        },
        { mode: gateway.mode, convexUrl: gateway.convexUrl },
      );
    }
    const resetPersonas: DemoPersonaId[] = [];
    for (const personaId of PERSONAS) {
      const session = jar.sessions[personaId];
      if (!session) continue;
      const read = await gateway.readSession(session);
      const result = await gateway.resetSession(session, read.snapshotVersion);
      if (!result.ok) {
        return jsonOk(
          {
            applied: false,
            mode: "convex-http",
            detail: result.message,
            requestId,
          },
          { mode: gateway.mode, convexUrl: gateway.convexUrl },
        );
      }
      resetPersonas.push(personaId);
    }
    return jsonOk(
      {
        applied: resetPersonas.length > 0,
        mode: "convex-http",
        detail:
          resetPersonas.length > 0
            ? `Reset ${resetPersonas.join(" and ")} to the seed.`
            : "The cookie had no persona session to reset.",
        requestId,
      },
      { mode: gateway.mode, convexUrl: gateway.convexUrl },
    );
  } catch (error) {
    return jsonError(error, requestId);
  }
}
