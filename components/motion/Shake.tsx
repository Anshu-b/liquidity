/**
 * @module
 * A short shake for a blocked modeled-sale leg.
 *
 * The highlight is a ring plus motion. The reason sentence stays in the card.
 * Nothing here submits an order.
 */
"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION } from "@/components/motion/timing";

/**
 * Shakes once while `active` is true.
 *
 * @param props - `active` when the engine blocked the leg. Children are the card.
 * @returns The card. Reduced motion keeps the ring and skips the shake.
 * Side effects: a transform animation.
 */
export function Shake({
  active,
  children,
  className,
}: {
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ring = active ? "ring-2 ring-copper" : "";
  return (
    <motion.div
      className={`${ring} ${className ?? ""}`}
      animate={active && !reduce ? { x: [0, -5, 5, -3, 3, 0] } : { x: 0 }}
      transition={{ duration: MOTION.shakeMs / 1000 }}
    >
      {children}
    </motion.div>
  );
}
