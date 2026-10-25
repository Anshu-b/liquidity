/**
 * @module
 * Entrance for the how-built essay.
 * The block is visible immediately. Only the vertical offset animates.
 * `prefers-reduced-motion` renders the children in place.
 */
"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * Slides a block up when it enters the viewport.
 *
 * Opacity stays 1, including before hydration, so a fast scroll, a print, or a
 * full-page screenshot still shows the copy. Without JavaScript the noscript
 * rule clears the offset.
 *
 * @param props.children - The block to show. Not transformed when motion is reduced.
 * @param props.className - Layout classes. The wrapper does not add margin.
 * @param props.delay - Seconds to wait after the block enters. Ignored when motion is reduced.
 * @returns The children, already readable, with a short slide when motion is allowed.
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
    <>
      <noscript>
        <style>{`[data-reveal]{opacity:1 !important;transform:none !important}`}</style>
      </noscript>
      <motion.div
        data-reveal=""
        className={className}
        initial={{ y: 12 }}
        whileInView={{ y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
        style={{ opacity: 1 }}
      >
        {children}
      </motion.div>
    </>
  );
}
