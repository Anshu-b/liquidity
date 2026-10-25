/**
 * @module
 * `GET /api/activity`.
 *
 * Session-scoped, paginated, read-only. The handler loads stored audit events,
 * provider runs, work items, and plan headers, then returns one page. It does
 * not append an audit row or call a provider.
 */
import { z } from "zod";
import { activityFeedResponseSchema } from "@/lib/contracts";
import { pageActivity } from "@/app/api/_lib/activityFeed";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z
      .string()
      .regex(/^[^\s|]{16,40}\|[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/)
      .optional(),
  })
  .strict();

/** Returns one page of stored activity for the cookie session. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      ...(url.searchParams.get("limit") ? { limit: url.searchParams.get("limit") } : {}),
      ...(url.searchParams.get("cursor") ? { cursor: url.searchParams.get("cursor") } : {}),
    });
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "Activity query parameters are not valid.");
    }
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const sources = await gateway.listActivitySources(opened.session);
    const page = pageActivity(sources, {
      ...(parsed.data.limit === undefined ? {} : { limit: parsed.data.limit }),
      ...(parsed.data.cursor === undefined ? {} : { cursor: parsed.data.cursor }),
    });
    if (page.unknownCursor) {
      throw new RouteFailure("INVALID_INPUT", "Activity cursor does not match a stored event.");
    }
    const body = activityFeedResponseSchema.parse({
      events: page.events,
      nextCursor: page.nextCursor,
      snapshotVersion: page.snapshotVersion,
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
