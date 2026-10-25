/**
 * @module
 * `POST /api/analyze`.
 *
 * Reads the Jeronimo fixture on the server and returns a funding analysis.
 * An empty object restores the fixture defaults. Nothing is stored.
 */
import { jsonError, jsonOk, newRequestId, RouteFailure } from "@/app/api/_lib/http";
import { runJeronimoAnalysis } from "@/app/api/_lib/analyzeFunding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns a read-only Jeronimo analysis.
 * The body is overrides only. The persona is not accepted from the client.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    const payload = await readJson(request);
    return jsonOk(runJeronimoAnalysis(payload, requestId));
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
