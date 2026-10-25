/**
 * @module
 * `POST /api/plan-chat`.
 * Same-origin only. There is no `Access-Control-Allow-Origin` header.
 */
import { registerCustomPlanChat } from "@/app/api/_lib/customPlanChat";
import { handlePlanChat } from "@/app/api/_lib/planChat";

registerCustomPlanChat();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Answers a question about the plan on screen. */
export function POST(request: Request): Promise<Response> {
  return handlePlanChat(request);
}
