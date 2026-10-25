/**
 * Production host selection.
 * `liquidity-app.biz` is the public demo. If that host does not answer, calls
 * use the previous Vercel origin. Neither value is a secret.
 */
import { PRODUCTION_BACKEND, PRODUCTION_FALLBACK } from "./config";

/** Which public origin a production call should use. */
export interface ResolvedProduction {
  /** Origin with no path. Either `PRODUCTION_BACKEND` or `PRODUCTION_FALLBACK`. */
  origin: string;
  /** True when the new domain did not answer and the Vercel origin was selected. */
  fellBack: boolean;
}

/**
 * Picks the production origin the popup should call.
 *
 * @param probe - Returns true when the origin answered an HTTP request. The default probe uses `fetch`.
 * @returns The new domain when the probe succeeds, otherwise the Vercel origin with `fellBack` true.
 *   A probe that throws is treated as unreachable, not as a successful host.
 * Side effects: the default probe performs one GET. A caller-supplied probe has whatever effects it defines.
 */
export async function resolveProductionOrigin(
  probe: (origin: string) => Promise<boolean> = probeOrigin,
): Promise<ResolvedProduction> {
  try {
    if (await probe(PRODUCTION_BACKEND)) {
      return { origin: PRODUCTION_BACKEND, fellBack: false };
    }
  } catch {
    // An unexpected probe failure is the same as an unreachable host.
  }
  return { origin: PRODUCTION_FALLBACK, fellBack: true };
}

/**
 * True when `origin` answers. DNS and connection failures are false.
 *
 * @param origin - Scheme and host, with no path.
 * @param timeoutMs - How long to wait, in milliseconds. The default is 2500.
 * @returns True when an HTTP response arrives, including a 4xx or 5xx. False when `fetch` throws.
 * Side effects: one GET. No body is read.
 */
export async function probeOrigin(origin: string, timeoutMs = 2500): Promise<boolean> {
  try {
    const response = await fetch(origin, {
      method: "GET",
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.status > 0;
  } catch {
    return false;
  }
}

/** A backend response, plus the origin that actually answered. */
export interface BackendResponse {
  response: Response;
  /** Origin the successful or HTTP-level response came from. */
  origin: string;
  /** True when the new domain threw and the Vercel origin was used instead. */
  fellBack: boolean;
}

/**
 * Calls one Liquidity path. A network failure on the new domain retries the Vercel origin once.
 * An HTTP error is returned as-is, because the host did answer.
 *
 * @param origin - Current production or local origin, with no path.
 * @param path - Path beginning with `/`.
 * @param init - `fetch` options. The caller sets headers and the body.
 * @param allowFallback - True only for the production choice. Localhost is never redirected.
 * @returns The response and the origin that produced it.
 * @throws The second network error, or the first when fallback is not allowed. No preview is invented.
 * Side effects: one or two HTTP calls.
 */
export async function fetchBackend(
  origin: string,
  path: string,
  init: RequestInit,
  allowFallback: boolean,
): Promise<BackendResponse> {
  try {
    const response = await fetch(`${origin}${path}`, init);
    return { response, origin, fellBack: false };
  } catch (error) {
    if (!allowFallback || origin !== PRODUCTION_BACKEND) throw error;
    const response = await fetch(`${PRODUCTION_FALLBACK}${path}`, init);
    return { response, origin: PRODUCTION_FALLBACK, fellBack: true };
  }
}
