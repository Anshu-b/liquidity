/**
 * @module
 * Delay between CREAO recovery polls.
 * The background loop and the demo client share this so a 429 slows both.
 */
import { CREAO_POLL_CAP_MS, CREAO_POLL_INTERVAL_MS } from "@/lib/contracts";

/**
 * Chooses the next wait.
 *
 * @param input.fallbackReason - Adapter reason. A `429` in the text doubles the wait.
 * @param input.streak - Consecutive 429s already observed. Zero after any other result.
 * @returns `delayMs` in milliseconds, and the streak to keep. A non-429 reason
 *   returns {@link CREAO_POLL_INTERVAL_MS} and streak 0. The delay never exceeds
 *   {@link CREAO_POLL_CAP_MS}. Does not throw.
 * Side effects: none.
 */
export function creaoPollDelayMs(input: { fallbackReason?: string; streak: number }): {
  delayMs: number;
  streak: number;
} {
  const limited = input.fallbackReason?.includes("429") === true;
  if (!limited) return { delayMs: CREAO_POLL_INTERVAL_MS, streak: 0 };
  const streak = input.streak + 1;
  const delayMs = Math.min(CREAO_POLL_CAP_MS, CREAO_POLL_INTERVAL_MS * 2 ** (streak - 1));
  return { delayMs, streak };
}
