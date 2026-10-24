import { describe, expect, it } from "vitest";
import { compareSnapshotVersion, nextSnapshotVersion } from "@/convex/lib/versionGuard";
import { resetRateLimited } from "@/convex/lib/time";

describe("compareSnapshotVersion", () => {
  it("accepts an equal non-negative integer counter", () => {
    expect(compareSnapshotVersion(3, 3)).toEqual({ ok: true, version: 3 });
    expect(compareSnapshotVersion(0, 0)).toEqual({ ok: true, version: 0 });
  });

  it("rejects a mismatch without incrementing", () => {
    expect(compareSnapshotVersion(4, 3)).toEqual({
      ok: false,
      code: "STALE_VERSION",
      current: 4,
      expected: 3,
    });
  });

  it("rejects fractional, negative, and unsafe numbers as stale", () => {
    expect(compareSnapshotVersion(1, 1.5).ok).toBe(false);
    expect(compareSnapshotVersion(-1, -1).ok).toBe(false);
    expect(compareSnapshotVersion(Number.NaN, Number.NaN).ok).toBe(false);
    expect(compareSnapshotVersion(1, Number.MAX_SAFE_INTEGER + 2).ok).toBe(false);
  });

  it("increments only through nextSnapshotVersion", () => {
    const check = compareSnapshotVersion(2, 2);
    expect(check.ok).toBe(true);
    if (check.ok) expect(nextSnapshotVersion(check.version)).toBe(3);
  });
});

describe("resetRateLimited", () => {
  const now = 1_000_000;

  it("allows four resets inside the minute and blocks the fifth", () => {
    const recent = [now - 1_000, now - 2_000, now - 3_000, now - 4_000];
    expect(resetRateLimited(recent, now)).toBe(false);
    expect(resetRateLimited([...recent, now - 5_000], now)).toBe(true);
  });

  it("ignores resets older than the window and timestamps in the future", () => {
    expect(resetRateLimited([now - 61_000, now - 120_000, now + 1_000], now)).toBe(false);
  });
});
