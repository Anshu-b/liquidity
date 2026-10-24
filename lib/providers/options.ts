/**
 * @module
 * Dependencies a factory accepts so tests can replace the network and the clock.
 */

/**
 * Enough of `fetch` for the adapters. Callers pass strings, so a test double
 * can take a string without accepting every `RequestInfo`.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Knobs shared by Claude, CREAO, and Nessie. */
export interface AdapterOptions {
  /** Defaults to `process.env`. Tests pass a plain object. */
  env?: Record<string, string | undefined>;
  /** Defaults to the global `fetch`. */
  fetchImpl?: FetchLike;
  /** Receives one already-redacted line. Defaults to `console.warn`. */
  log?: (message: string) => void;
  /** Clock for observation timestamps. Defaults to `new Date()`. */
  now?: () => Date;
  /**
   * Wall-clock budget for one operation, including its single retry, in milliseconds.
   * Clamped to 8_000. Defaults to 8_000.
   */
  totalBudgetMs?: number;
  /** Test hook. Production uses `AbortSignal.timeout`. */
  createSignal?: (timeoutMs: number) => AbortSignal;
}

/**
 * @param options - Partial factory input.
 * @returns A log function that warns with an already-redacted line.
 * Side effects: the default logger writes to stderr via `console.warn`.
 */
export function resolveLog(options: AdapterOptions | undefined): (message: string) => void {
  return options?.log ?? ((message) => console.warn(message));
}
