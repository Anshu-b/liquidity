/**
 * @module
 * One-time scroll reveal for the how-built essay.
 * `prefers-reduced-motion` renders the children in place.
 */
"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * Fades a block in when it enters the viewport.
 *
 * @param props.children - The block to reveal. Not transformed when motion is reduced.
 * @param props.className - Layout classes. The motion wrapper does not add margin.
 * @param props.delay - Seconds to wait after the block enters. Ignored when motion is reduced.
 * @returns The children, with a short entrance when motion is allowed.
 * Side effects: none. The animation does not fetch.
 */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-48px" }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
