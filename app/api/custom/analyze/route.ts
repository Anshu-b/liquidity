/**
 * @module
 * `POST /api/custom/analyze`.
 *
 * Validates a custom situation and returns the optimizer's plan. It does not
 * store a plan, open a session, or call a provider. There is no
 * `Access-Control-Allow-Origin` header.
 */
import { handleCustomAnalyze } from "@/lib/custom/handle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Plans the posted situation.
 *
 * @param request - JSON `{ situation, marketShock? }`. Amounts are cents.
 * @returns The view, or a field-error body. Oversized bodies are 413. Bursts are 429.
 * Side effects: the in-memory rate window.
 */
export function POST(request: Request): Promise<Response> {
  return handleCustomAnalyze(request);
}
