/**
 * @module
 * HTTP boundary for `POST /api/custom/analyze`.
 *
 * Rejects oversized bodies and bursts of requests. It does not set
 * `Access-Control-Allow-Origin`. The planner is `analyzeCustomSituation`.
 */
import { analyzeCustomSituation } from "@/lib/custom/analyze";

/** Largest accepted JSON body, in characters. */
export const CUSTOM_MAX_BODY_CHARS = 48_000;

/** Requests allowed for one client inside `CUSTOM_RATE_WINDOW_MS`. */
export const CUSTOM_RATE_LIMIT = 40;

/** Rate-limit window in milliseconds. */
export const CUSTOM_RATE_WINDOW_MS = 10_000;

const hits = new Map<string, number[]>();

/**
 * Decides whether another custom plan is inside the window.
 *
 * @param key - Client address or another stable label. Not a secret.
 * @param now - Current timestamp in milliseconds.
 * @returns True when the call may proceed.
 * Side effects: records the timestamp when the call is allowed.
 */
export function takeCustomSlot(key: string, now: number): boolean {
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < CUSTOM_RATE_WINDOW_MS);
  if (recent.length >= CUSTOM_RATE_LIMIT) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

/**
 * Clears the in-memory window. Tests use this so one file does not starve the next.
 *
 * @returns Nothing.
 * Side effects: drops recorded timestamps.
 */
export function resetCustomSlots(): void {
  hits.clear();
}

/**
 * Plans one posted situation.
 *
 * @param request - JSON body `{ situation, marketShock? }`. `marketShock` is `0` or `0.25`.
 * @param now - Clock for the rate limit. Defaults to `Date.now()`.
 * @returns 200 with the view, 400 for invalid input, 413 for a large body, or 429 when the window is full.
 *   The response never sets `Access-Control-Allow-Origin`.
 * Side effects: updates the in-memory rate window.
 */
export async function handleCustomAnalyze(request: Request, now = Date.now()): Promise<Response> {
  const text = await request.text();
  if (text.length > CUSTOM_MAX_BODY_CHARS) {
    return json({ error: "That scenario is too large to plan." }, 413);
  }
  const key = clientKey(request);
  if (!takeCustomSlot(key, now)) {
    return json({ error: "Too many plans were requested. Wait a moment and try again." }, 429);
  }
  let payload: unknown;
  try {
    payload = text.trim() === "" ? {} : (JSON.parse(text) as unknown);
  } catch {
    return json({ error: "The request body must be JSON." }, 400);
  }
  try {
    const result = analyzeCustomSituation(payload);
    if (!result.ok) {
      return json({ error: result.error, fields: result.fields }, 400);
    }
    return json(result.view, 200);
  } catch {
    return json({ error: "The sandbox could not finish that plan." }, 500);
  }
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || "local";
  return raw.slice(0, 80);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}
