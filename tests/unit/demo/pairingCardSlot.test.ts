/**
 * Pairing-card placement. No DOM and no network.
 */
import { describe, expect, it } from "vitest";
import { pairingCardSlot, type PairingBox } from "@/components/demo/pairingCardSlot";

const view = { width: 288, height: 200, viewportWidth: 1440, viewportHeight: 900 };

describe("pairing card slot", () => {
  it("keeps an empty screen on the right, high or low", () => {
    expect(pairingCardSlot(view, [], "top")).toEqual({ left: 1136, top: 16 });
    expect(pairingCardSlot(view, [], "bottom")).toEqual({ left: 1136, top: 684 });
  });

  it("steps left when the right side is covered", () => {
    const rightSide: PairingBox = { left: 1100, top: 0, right: 1440, bottom: 900 };
    expect(pairingCardSlot(view, [rightSide], "top")).toEqual({ left: 800, top: 16 });
  });

  it("sits above a footer line on the right", () => {
    const footer: PairingBox = { left: 1000, top: 860, right: 1420, bottom: 884 };
    const slot = pairingCardSlot(view, [footer], "bottom");
    expect(slot.left).toBe(1136);
    expect(slot.top + view.height).toBeLessThanOrEqual(footer.top - 8);
  });

  it("returns a margin slot when the card cannot fit", () => {
    const slot = pairingCardSlot(
      { width: 2000, height: 2000, viewportWidth: 1440, viewportHeight: 900 },
      [],
      "top",
    );
    expect(slot).toEqual({ left: 0, top: 0 });
  });
});
