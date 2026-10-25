/**
 * @module
 * Tweens a displayed cent amount toward the published figure.
 * The `value` attribute is always the engine cents, including while the text is in flight.
 * Null stays "Not computed" and is never drawn as zero.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { animate } from "framer-motion";
import { cents } from "@/lib/contracts";
import { formatCents } from "@/components/jeronimo/motion/format";
import { DURATION, EASING } from "@/components/jeronimo/motion/tokens";
import { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";

/** Props for `AnimatedNumber`. */
export interface AnimatedNumberProps {
  /** Integer cents, or null when the engine did not publish a figure. */
  amountCents: number | null;
  /** Accessible name. Defaults to the formatted engine amount. */
  label?: string;
  className?: string;
}

/**
 * Animated dollar figure.
 *
 * @param props - The published cents and an optional accessible name.
 * @returns A `<data>` element whose value is the engine cents, or "Not computed" when cents are null.
 * Side effects: a short tween when both the previous and next figures are numbers.
 * Reduced motion, a null figure, and the first published number snap. `formatCents` throws when the
 * published cents are not a safe integer.
 */
export function AnimatedNumber({ amountCents, label, className = "" }: AnimatedNumberProps) {
  const reduced = usePrefersReducedMotion();
  const previous = useRef<number | null>(amountCents);
  const [published, setPublished] = useState(amountCents);
  const [display, setDisplay] = useState<number | null>(amountCents);
  const snap = amountCents === null || reduced || published === null;

  if (amountCents !== published) {
    setPublished(amountCents);
    if (snap) setDisplay(amountCents);
  } else if (snap && display !== amountCents) {
    setDisplay(amountCents);
  }

  useEffect(() => {
    if (amountCents === null || reduced) {
      previous.current = amountCents;
      return;
    }
    const from = previous.current;
    previous.current = amountCents;
    if (from === null || from === amountCents) return;
    const controls = animate(from, amountCents, {
      duration: DURATION.number,
      ease: EASING.out,
      onUpdate: (value) => setDisplay(Math.round(value)),
    });
    return () => controls.stop();
  }, [amountCents, reduced]);

  if (amountCents === null || display === null) {
    return <span className={`text-sm text-muted ${className}`}>Not computed</span>;
  }

  const publishedLabel = formatCents(amountCents);
  return (
    <data
      value={cents(amountCents)}
      aria-label={label ?? publishedLabel}
      className={`font-mono tabular-nums tracking-tight text-ink ${className}`}
    >
      {formatCents(display)}
    </data>
  );
}
