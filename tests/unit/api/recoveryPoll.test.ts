/**
 * CREAO poll delay. A 429 grows the wait. Any other result returns to 4.5 seconds.
 */
import { describe, expect, it } from "vitest";
import { CREAO_POLL_CAP_MS, CREAO_POLL_INTERVAL_MS } from "@/lib/contracts";
import { creaoPollDelayMs } from "@/lib/api/recoveryPoll";

describe("creaoPollDelayMs", () => {
  it("waits 4.5 seconds until a 429, then doubles up to the cap", () => {
    expect(creaoPollDelayMs({ streak: 0 })).toEqual({
      delayMs: CREAO_POLL_INTERVAL_MS,
      streak: 0,
    });
    expect(CREAO_POLL_INTERVAL_MS).toBe(4_500);
    expect(creaoPollDelayMs({ fallbackReason: "artifact missing", streak: 3 })).toEqual({
      delayMs: 4_500,
      streak: 0,
    });
    const first = creaoPollDelayMs({ fallbackReason: "retryable: http 429 (1/5)", streak: 0 });
    expect(first).toEqual({ delayMs: 4_500, streak: 1 });
    const second = creaoPollDelayMs({ fallbackReason: "http 429", streak: first.streak });
    expect(second).toEqual({ delayMs: 9_000, streak: 2 });
    const third = creaoPollDelayMs({ fallbackReason: "429", streak: second.streak });
    expect(third).toEqual({ delayMs: 18_000, streak: 3 });
    const capped = creaoPollDelayMs({ fallbackReason: "429", streak: third.streak });
    expect(capped).toEqual({ delayMs: CREAO_POLL_CAP_MS, streak: 4 });
    expect(CREAO_POLL_CAP_MS).toBe(20_000);
    expect(creaoPollDelayMs({ fallbackReason: "running", streak: capped.streak })).toEqual({
      delayMs: 4_500,
      streak: 0,
    });
  });
});
