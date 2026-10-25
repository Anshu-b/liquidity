/**
 * @module
 * Chooses a viewport slot for the pairing card so it does not cover other text.
 * This file does not read the DOM and does not mint a code.
 */

/** A rectangle in CSS pixels. */
export interface PairingBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Card size and viewport, both in CSS pixels. */
export interface PairingSlotInput {
  /** Card width in CSS pixels. */
  width: number;
  /** Card height in CSS pixels. */
  height: number;
  /** Viewport width in CSS pixels. */
  viewportWidth: number;
  /** Viewport height in CSS pixels. */
  viewportHeight: number;
}

const MARGIN = 16;
const GAP = 8;
const STEP = 8;

/**
 * Picks a fixed position for the pairing card.
 *
 * @param input - Card and viewport size in CSS pixels.
 * @param obstacles - Visible text rectangles in CSS pixels. The card must miss each one.
 * @param prefer - `top` tries the highest clear row. `bottom` tries the lowest. Both stay on the right.
 * @returns `top` and `left` in CSS pixels. The card stays 16px inside the viewport when it fits.
 *   When every candidate covers text, the bottom-right margin is returned. Does not throw.
 * Side effects: none.
 */
export function pairingCardSlot(
  input: PairingSlotInput,
  obstacles: readonly PairingBox[],
  prefer: "top" | "bottom",
): { top: number; left: number } {
  const maxLeft = input.viewportWidth - input.width - MARGIN;
  const maxTop = input.viewportHeight - input.height - MARGIN;
  const fallback = {
    left: Math.max(0, input.viewportWidth - input.width),
    top: Math.max(0, input.viewportHeight - input.height),
  };
  if (maxLeft < MARGIN || maxTop < MARGIN) return fallback;

  const lefts = steps(MARGIN, maxLeft);
  const tops = steps(MARGIN, maxTop);
  if (prefer === "bottom") tops.reverse();
  for (let index = lefts.length - 1; index >= 0; index -= 1) {
    const left = lefts[index] ?? MARGIN;
    for (const top of tops) {
      if (clear(left, top, input.width, input.height, obstacles)) return { left, top };
    }
  }
  return { left: maxLeft, top: prefer === "bottom" ? maxTop : MARGIN };
}

function steps(start: number, end: number): number[] {
  const values: number[] = [];
  for (let value = start; value <= end; value += STEP) values.push(value);
  if (values[values.length - 1] !== end) values.push(end);
  return values;
}

function clear(
  left: number,
  top: number,
  width: number,
  height: number,
  obstacles: readonly PairingBox[],
): boolean {
  const box = {
    left: left - GAP,
    top: top - GAP,
    right: left + width + GAP,
    bottom: top + height + GAP,
  };
  return !obstacles.some(
    (obstacle) =>
      box.left < obstacle.right &&
      box.right > obstacle.left &&
      box.top < obstacle.bottom &&
      box.bottom > obstacle.top,
  );
}
