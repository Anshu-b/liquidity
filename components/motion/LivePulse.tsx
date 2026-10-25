/**
 * @module
 * Pulse for a provider pill that has a verified live call.
 *
 * Fixture and "not configured" pills stay still. The words on the pill remain
 * the status. The dot only repeats them.
 */
"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Wraps a status pill.
 *
 * @param props - `active` is true only for a verified live provider. Children are the pill.
 * @returns The pill, with a pulsing dot when the provider is live.
 * Side effects: a CSS pulse. Reduced motion keeps the dot still.
 */
export function LivePulse({ active, children }: { active: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  if (!active) return children;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full bg-mint ${reduce ? "" : "live-pulse"}`}
      />
      {children}
    </span>
  );
}
