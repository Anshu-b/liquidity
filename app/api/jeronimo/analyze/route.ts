/**
 * @module
 * `POST /api/jeronimo/analyze`.
 *
 * The Jeronimo shell posts twist controls here. The body is mapped onto the
 * same read-only analysis as `POST /api/analyze`. Nothing is stored.
 */
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns a read-only Jeronimo analysis for the shell.
 * A caller's `requestId` is echoed so a late response can be ignored.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const payload = await readJson(request);
    return jsonOk(runJeronimoShellAnalysis(payload, requestId));
  } catch (error) {
    return jsonError(error, requestId);
  }
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
}
