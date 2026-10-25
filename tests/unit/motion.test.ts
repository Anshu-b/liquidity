import { describe, expect, it } from "vitest";
import { MOTION, countTone } from "@/components/motion/timing";

describe("motion timing", () => {
  it("keeps each beat under a second", () => {
    expect(MOTION.countMs).toBeLessThanOrEqual(800);
    expect(MOTION.staggerMs).toBeLessThanOrEqual(80);
    expect(MOTION.shakeMs).toBeLessThanOrEqual(500);
    expect(MOTION.approveMs).toBeLessThanOrEqual(1000);
  });

  it("colors a rising figure copper and a falling figure forest", () => {
    expect(countTone(151_900, 370_900)).toBe("copper");
    expect(countTone(370_900, 151_900)).toBe("forest");
    expect(countTone(null, 151_900)).toBe("ink");
    expect(countTone(17000, 17000)).toBe("ink");
  });
});
