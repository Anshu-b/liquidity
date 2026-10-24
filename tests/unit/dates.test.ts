import { describe, expect, it } from "vitest";
import { isoDate } from "@/lib/contracts";
import { addBusinessDays, businessDaysBefore, isBusinessDay } from "@/lib/finance";

describe("business days", () => {
  it("observes the 2026 federal holidays the demo calendar depends on", () => {
    expect(isBusinessDay(isoDate("2026-10-12"))).toBe(false);
    expect(isBusinessDay(isoDate("2026-11-11"))).toBe(false);
    expect(isBusinessDay(isoDate("2026-11-26"))).toBe(false);
    expect(isBusinessDay(isoDate("2026-10-24"))).toBe(false);
    expect(isBusinessDay(isoDate("2026-10-26"))).toBe(true);
  });

  it("pulls November 2 rent back two business days to October 29", () => {
    expect(businessDaysBefore(isoDate("2026-11-02"), 2)).toBe("2026-10-29");
    expect(businessDaysBefore(isoDate("2026-11-04"), 2)).toBe("2026-11-02");
    expect(businessDaysBefore(isoDate("2026-11-05"), 2)).toBe("2026-11-03");
    expect(businessDaysBefore(isoDate("2026-12-23"), 2)).toBe("2026-12-21");
  });

  it("settles a transfer initiated on the next business day one business day later", () => {
    expect(addBusinessDays(isoDate("2026-10-26"), 1)).toBe("2026-10-27");
    expect(addBusinessDays(isoDate("2026-10-27"), 1)).toBe("2026-10-28");
  });
});
