/**
 * @module
 * Staggered entrance for cards and ranked rows.
 *
 * The parent names the variant. Children ease in a few dozen milliseconds
 * apart. Reduced motion renders the same tags with no offset.
 */
"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION } from "@/components/motion/timing";

const list = {
  hidden: {},
  show: { transition: { staggerChildren: MOTION.staggerMs / 1000 } },
};

const item = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
  },
};

/**
 * A list whose items enter in order.
 *
 * @param props - Classes and the items. Each item should be a `StaggerItem`.
 * @returns A `ul`. Reduced motion skips the stagger.
 * Side effects: none beyond the entrance animation.
 */
export function StaggerList({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <ul className={className}>{children}</ul>;
  return (
    <motion.ul className={className} initial="hidden" animate="show" variants={list}>
      {children}
    </motion.ul>
  );
}

/**
 * One staggered list item.
 *
 * @param props - Classes and the card body.
 * @returns An `li`.
 * Side effects: none beyond the entrance animation.
 */
export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <li className={className}>{children}</li>;
  return (
    <motion.li className={className} variants={item}>
      {children}
    </motion.li>
  );
}

/**
 * A grid whose cards enter in order.
 *
 * @param props - Classes and the cards. Each card should be a `StaggerCard`.
 * @returns A `div`.
 * Side effects: none beyond the entrance animation.
 */
export function StaggerGroup({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial="hidden" animate="show" variants={list}>
      {children}
    </motion.div>
  );
}

/**
 * One staggered card.
 *
 * @param props - Classes and the card body.
 * @returns A `div`.
 * Side effects: none beyond the entrance animation.
 */
export function StaggerCard({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}
