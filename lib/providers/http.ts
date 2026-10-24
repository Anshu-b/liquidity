/**
 * @module
 * One JSON request with an 8 second budget and at most one retry.
 * Thrown errors name the provider and the status. They do not include the URL,
 * because a Nessie URL carries the API key.
 */
import { ProviderHttpError } from "@/lib/providers/errors";
import type { FetchLike } from "@/lib/providers/options";
import { redactSecrets } from "@/lib/providers/redact";

/** How many bytes of a response we will parse. Larger bodies fail closed. */
const MAX_BODY_CHARS = 1_000_000;

/** Demo cap for one provider operation, including the retry, in milliseconds. */
export const PROVIDER_BUDGET_MS = 8_000;

const MIN_ATTEMPT_MS = 50;

/** Input to `requestJson`. */
export interface RequestPolicy {
  provider: string;
  url: string;
  init?: RequestInit;
  /** Per-attempt ceiling in milliseconds. Also clamped by the remaining budget. */
  attemptTimeoutMs: number;
  /** Wall-clock budget for both attempts. Defaults to 8 seconds and never exceeds it. */
  totalBudgetMs?: number;
  /** When false, a timeout or a dropped socket is not sent again. */
  retryNetwork: boolean;
  /**
   * Status codes that may be tried once more.
   * A money-moving call leaves this empty. CREAO may list 503 because that
   * status means the run was not dispatched.
   */
  retryStatuses?: readonly number[];
  fetchImpl?: FetchLike;
  now?: () => number;
  createSignal?: (timeoutMs: number) => AbortSignal;
}

/** A response whose body parsed as JSON, or an empty body. */
export interface JsonResponse {
  status: number;
  body: unknown;
}

/**
 * Sends one HTTP request and, when the policy allows, retries it once.
 *
 * @param policy - URL, budget, and which failures may be repeated.
 * @returns The status and the parsed JSON body. An empty body is `null`.
 * @throws `ProviderHttpError` when the budget is spent or the body is not JSON.
 * The message does not include the URL or the response body.
 * Side effects: network I/O through `fetch`.
 */
export async function requestJson(policy: RequestPolicy): Promise<JsonResponse> {
  const fetchImpl = policy.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = policy.now ?? Date.now;
  const budget = Math.min(policy.totalBudgetMs ?? PROVIDER_BUDGET_MS, PROVIDER_BUDGET_MS);
  const deadline = now() + budget;
  const createSignal =
    policy.createSignal ?? ((timeoutMs: number) => AbortSignal.timeout(timeoutMs));
  let lastError = new ProviderHttpError(policy.provider, null, false, "network");

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remaining = deadline - now();
    if (attempt > 0 && remaining < MIN_ATTEMPT_MS) break;
    const timeoutMs = Math.max(
      MIN_ATTEMPT_MS,
      Math.min(policy.attemptTimeoutMs, PROVIDER_BUDGET_MS, remaining),
    );
    try {
      const response = await fetchImpl(policy.url, {
        ...policy.init,
        signal: createSignal(timeoutMs),
      });
      const text = await readLimited(response, policy.provider);
      if (!response.ok) {
        const retryable = (policy.retryStatuses ?? []).includes(response.status);
        lastError = new ProviderHttpError(policy.provider, response.status, retryable, "http");
        if (retryable && attempt === 0) continue;
        throw lastError;
      }
      if (text.length === 0) return { status: response.status, body: null };
      try {
        return { status: response.status, body: JSON.parse(text) as unknown };
      } catch {
        throw new ProviderHttpError(policy.provider, response.status, false, "invalid_json");
      }
    } catch (error) {
      if (error instanceof ProviderHttpError) {
        if (error.retryable && attempt === 0 && deadline - now() >= MIN_ATTEMPT_MS) {
          lastError = error;
          continue;
        }
        throw error;
      }
      const timedOut = isTimeout(error);
      const retryable = policy.retryNetwork;
      lastError = new ProviderHttpError(
        policy.provider,
        null,
        retryable,
        timedOut ? "timeout" : "network",
      );
      if (retryable && attempt === 0 && deadline - now() >= MIN_ATTEMPT_MS) continue;
      throw lastError;
    }
  }
  throw lastError;
}

/**
 * Strips userinfo and query strings from a base URL so a copied key cannot hide in it.
 *
 * @param raw - Configured base URL.
 * @param fallback - Base URL used when `raw` is empty or not http(s).
 * @returns An origin plus path, without a trailing slash or a query.
 * Side effects: none.
 */
export function sanitizeBaseUrl(raw: string | null, fallback: string): string {
  const candidate = raw && raw.trim().length > 0 ? raw.trim() : fallback;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

/**
 * @param provider - Name used in the log line.
 * @param operation - Method that fell back, such as `listAccounts`.
 * @param reason - Short cause. It is passed through `redactSecrets`.
 * @param log - Sink that receives one line.
 * Side effects: calls `log`.
 */
export function logFixtureFallback(
  provider: string,
  operation: string,
  reason: string,
  log: (message: string) => void,
): void {
  log(redactSecrets(`[liquidity] ${provider} ${operation} using fixture: ${reason}`));
}

/**
 * @param response - Fetch response whose body has not been read.
 * @param provider - Name placed on the error if the body is too large.
 * @returns The body text.
 * @throws `ProviderHttpError` when the body exceeds `MAX_BODY_CHARS`. The text is discarded.
 * Side effects: reads the response stream.
 */
async function readLimited(response: Response, provider: string): Promise<string> {
  const text = await response.text();
  if (text.length > MAX_BODY_CHARS) {
    throw new ProviderHttpError(provider, response.status, false, "invalid_json");
  }
  return text;
}

/**
 * @param error - A rejection from `fetch` or `AbortSignal`.
 * @returns True when the attempt ended because the timer aborted it.
 * Side effects: none.
 */
function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}
