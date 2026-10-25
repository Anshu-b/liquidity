import { describe, expect, it } from "vitest";
import {
  TIMELINE_POINT_CAP,
  buildTimeline,
  capDates,
} from "@/components/jeronimo/timeline/geometry";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

function iso(index: number): string {
  const next = new Date(Date.UTC(2026, 0, 1) + index * 86_400_000);
  const month = String(next.getUTCMonth() + 1).padStart(2, "0");
  const day = String(next.getUTCDate()).padStart(2, "0");
  return `${next.getUTCFullYear()}-${month}-${day}`;
}

describe("forecast geometry", () => {
  it("keeps the first, last, and required dates inside 60 points", () => {
    const dates = Array.from({ length: 80 }, (_, index) => iso(index));
    const required = dates[40] ?? "";
    const capped = capDates(dates, [required]);
    expect(capped).toHaveLength(TIMELINE_POINT_CAP);
    expect(capped[0]).toBe(dates[0]);
    expect(capped.at(-1)).toBe(dates.at(-1));
    expect(capped).toContain(required);
  });

  it("reads published cents and omits an empty plan lane", () => {
    const card = buildTimeline(cardThenSellFixture.timeline, ["2026-11-13", "2026-11-18"]);
    const breach = card.points.find((point) => point.date === "2026-10-30");
    expect(breach?.withPurchase.checkingCents).toBe(-45_000);
    expect(breach?.withPlan?.checkingCents).toBe(20_000);
    expect(breach?.baseline.checkingCents).toBe(20_000);
    expect(breach?.purchaseBelowFloor).toBe(true);
    expect(card.planPath).not.toBeNull();
    expect(card.dates.length).toBeLessThanOrEqual(TIMELINE_POINT_CAP);

    const debit = buildTimeline(debitFixture.timeline);
    expect(debit.planPath).toBeNull();
    expect(debit.withPlan).toBeNull();
    const uncovered = debit.points.find((point) => point.date === "2026-10-26");
    expect(uncovered?.withPurchase.checkingCents).toBe(-195_000);
    expect(uncovered?.withPlan).toBeNull();
  });
});
