/**
 * @module
 * A short confirmation when a plan is approved.
 *
 * The flash says the decision was recorded and execution is still withheld.
 * It does not claim a transfer or a trade.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { MOTION } from "@/components/motion/timing";

/**
 * Check and a few mint bits, once, when approval becomes true.
 *
 * @param props - `active` after the user approves. Further renders do not replay.
 * @returns An overlay, or nothing before approval and under reduced motion.
 * Side effects: a timer that clears the overlay.
 */
export function ApproveBurst({ active }: { active: boolean }) {
  const reduce = useReducedMotion();
  const played = useRef(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!active || reduce || played.current) return;
    played.current = true;
    setOn(true);
    const timer = window.setTimeout(() => setOn(false), MOTION.approveMs);
    return () => window.clearTimeout(timer);
  }, [active, reduce]);

  if (!on) return null;
  return (
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
      aria-hidden="true"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <span
          key={index}
          className="confetti-bit"
          style={{ left: `${10 + index * 11}%`, animationDelay: `${index * 35}ms` }}
        />
      ))}
      <span className="absolute bottom-3 right-3 rounded-full bg-mint px-3 py-1 text-xs font-medium text-ink">
        Approved · simulation only
      </span>
    </span>
  );
}
