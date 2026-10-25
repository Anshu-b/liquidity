/**
 * @module
 * Layout morph for a before/after pair.
 *
 * The frame eases into its new size when the delayed plan arrives. It does
 * not change the two figures. Those stay engine cents.
 */
"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * Smooth layout wrapper.
 *
 * @param props - Classes and the before/after content.
 * @returns A `div`. Reduced motion keeps a static div.
 * Side effects: a layout animation when the children change size.
 */
export function MorphFrame({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      layout
      className={className}
      transition={{ layout: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
    >
      {children}
    </motion.div>
  );
}
