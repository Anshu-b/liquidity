/**
 * @module
 * Browser call for the Jeronimo analysis route.
 *
 * The route is owned by the integration agent. This client sends the twist
 * inputs and the request id. It does not compute a plan when the route is absent.
 */
import type { TwistInput } from "@/components/jeronimo/state/model";

/** Body posted to `POST /api/jeronimo/analyze`. Amounts are integer cents. */
export interface AnalyzeRequest extends TwistInput {
  /** Client id echoed back so a late response can be ignored. */
  requestId: string;
}

/**
 * Failure from the analysis route.
 * `status` is the HTTP status. `message` is safe to show.
 */
export class AnalyzeError extends Error {
  readonly status: number;

  /**
   * @param status - HTTP status. `0` when the body was not JSON.
   * @param message - Sentence for the stage. No response body is attached.
   */
  constructor(status: number, message: string) {
    super(message);
    this.name = "AnalyzeError";
    this.status = status;
  }
}

/**
 * Asks the funding engine for a Jeronimo analysis.
 *
 * @param input - Twist controls plus the request id this call owns.
 * @param signal - Aborts the fetch when a newer control change supersedes it.
 * @returns The JSON body. The caller decides whether it is still current.
 * @throws AnalyzeError when the route is missing, rejects the body, or returns non-JSON.
 * Side effects: `POST /api/jeronimo/analyze` with the demo cookie, if one exists.
 */
export async function postJeronimoAnalysis(
  input: AnalyzeRequest,
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/jeronimo/analyze", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AnalyzeError(0, "The analysis did not complete.");
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new AnalyzeError(response.status, "The analysis did not complete.");
    }
  }
  if (!response.ok) {
    throw new AnalyzeError(response.status, messageForStatus(response.status, payload));
  }
  return payload;
}

/**
 * Creates an id for one analysis call.
 *
 * @returns A UUID when the platform provides one, otherwise a unique string.
 * Side effects: none.
 */
export function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function messageForStatus(status: number, payload: unknown): string {
  if (status === 404) return "The analysis service is not available yet.";
  const message = readErrorMessage(payload);
  if (message) return message;
  if (status === 401 || status === 403)
    return "The demo session is not available for this analysis.";
  return "The analysis did not complete.";
}

function readErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const error = (payload as { error?: { message?: unknown } }).error;
  if (!error || typeof error.message !== "string") return null;
  const message = error.message.trim();
  if (!message || message.length > 240) return null;
  return message;
}
