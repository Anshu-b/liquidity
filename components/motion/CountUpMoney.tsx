/**
 * @module
 * Counts an integer-cent figure toward the engine value.
 *
 * The first paint shows the published number. Later changes count. A null
 * amount stays "Not computed" and is never replaced with zero.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { cents, formatUsd } from "@/lib/contracts";
import { MOTION, countTone, type CountTone } from "@/components/motion/timing";

const SIZE_CLASS = {
  sm: "text-sm",
  md: "text-2xl",
  lg: "text-3xl",
  xl: "text-4xl sm:text-[2.75rem]",
} as const;

const TONE_CLASS: Record<CountTone, string> = {
  ink: "text-ink",
  forest: "text-forest",
  copper: "text-copper",
};

/**
 * Animated dollar figure.
 *
 * @param props - Cents, size, and an accessible name. `fromCents` forces the start of the next count.
 * @returns A `<data>` element whose value settles on the engine cents, or a gap when cents are null.
 * Side effects: a short animation. `prefers-reduced-motion` skips it.
 */
export function CountUpMoney({
  amountCents,
  size = "md",
  label,
  fromCents,
}: {
  amountCents: number | null;
  size?: keyof typeof SIZE_CLASS;
  label?: string;
  /** Starting cents for the next change. Omit to continue from the last painted figure. */
  fromCents?: number | null;
}) {
  const reduce = useReducedMotion();
  const remembered = useRef<number | null>(amountCents);
  const [display, setDisplay] = useState<number | null>(amountCents);
  const [tone, setTone] = useState<CountTone>("ink");

  useEffect(() => {
    if (amountCents === null) return;
    const from = fromCents ?? remembered.current;
    remembered.current = amountCents;
    if (reduce || from === null || from === amountCents) {
      setDisplay(amountCents);
      setTone("ink");
      return;
    }
    setTone(countTone(from, amountCents));
    const controls = animate(from, amountCents, {
      duration: MOTION.countMs / 1000,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (value) => setDisplay(Math.round(value)),
      onComplete: () => setTone("ink"),
    });
    return () => controls.stop();
  }, [amountCents, fromCents, reduce]);

  if (amountCents === null || display === null) {
    return <span className="text-sm font-medium text-muted">Not computed</span>;
  }

  const value = cents(display);
  return (
    <data
      value={cents(amountCents)}
      aria-label={label}
      className={`font-mono font-medium tabular-nums tracking-tight transition-colors duration-300 ${SIZE_CLASS[size]} ${TONE_CLASS[tone]}`}
    >
      {formatUsd(value)}
    </data>
  );
}
