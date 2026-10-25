/**
 * Landing illustration dollars. Cents stay off the homepage balances.
 */
import { describe, expect, it } from "vitest";
import { formatWholeDollars } from "@/components/landing/format";

describe("formatWholeDollars", () => {
  it("prints fixture balances without cents", () => {
    expect(formatWholeDollars(180_000)).toBe("$1,800");
    expect(formatWholeDollars(600_000)).toBe("$6,000");
    expect(formatWholeDollars(200_000)).toBe("$2,000");
    expect(formatWholeDollars(219_000)).toBe("$2,190");
    expect(formatWholeDollars(300_000)).toBe("$3,000");
    expect(formatWholeDollars(1_850_000)).toBe("$18,500");
    expect(formatWholeDollars(240_000)).toBe("$2,400");
    expect(formatWholeDollars(4_000_000)).toBe("$40,000");
    expect(formatWholeDollars(-62_500)).toBe("-$625");
    expect(formatWholeDollars(180_050)).toBe("$1,800");
    expect(formatWholeDollars(Number.NaN)).toBe("$0");
    for (const amount of [180_000, 600_000, 1_850_000, 4_000_000]) {
      expect(formatWholeDollars(amount)).not.toMatch(/\.\d{2}$/);
    }
  });
});
