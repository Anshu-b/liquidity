/**
 * @module
 * One SVG movement. Checkout is a solid forest curve. Later is a copper curve
 * that settles into a dash. Infeasible candidates stay muted.
 */
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import type { PlacedFlow } from "@/components/jeronimo/flow/layout";
import { DURATION, EASING, motionSeconds } from "@/components/jeronimo/motion/tokens";
import type { DiagramTone } from "@/components/jeronimo/motion/truth";

/**
 * Draws one path.
 *
 * @param props - Geometry, tone, and whether to play the draw.
 * @returns SVG paths. The accessible control is the HTML button in the diagram, not this shape.
 * Side effects: records when the draw finishes so a later path can show its dash.
 */
export function FlowPath({
  placed,
  tone,
  reduced,
  animate,
  onSettled,
}: {
  placed: PlacedFlow;
  tone: DiagramTone;
  reduced: boolean;
  animate: boolean;
  /** Called once when the draw reaches its final frame. A repeat call is the parent's concern. */
  onSettled?: () => void;
}) {
  const later = placed.flow.phase === "later";
  const instant = reduced || !animate;
  const [settled, setSettled] = useState(instant);
  const muted = tone === "infeasible";
  const stroke = muted ? "var(--muted)" : later ? "var(--copper)" : "var(--forest)";
  const showDash = later && settled;
  return (
    <g
      data-flow-key={placed.key}
      data-from={placed.flow.fromNode}
      data-to={placed.flow.toNode}
      data-phase={placed.flow.phase}
      data-implies-checkout={later ? "false" : "true"}
      data-stroke={muted ? "muted" : later ? "copper" : "forest"}
    >
      {later ? (
        <path
          d={placed.d}
          fill="none"
          stroke={stroke}
          strokeWidth={placed.width}
          strokeLinecap="round"
          strokeDasharray="5 7"
          vectorEffect="non-scaling-stroke"
          opacity={showDash ? 0.95 : 0}
        />
      ) : null}
      <motion.path
        d={placed.d}
        fill="none"
        stroke={stroke}
        strokeWidth={placed.width}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={instant ? false : { pathLength: 0, opacity: 0.25 }}
        animate={{ pathLength: 1, opacity: showDash ? 0 : 0.95 }}
        transition={{
          duration: motionSeconds(instant, DURATION.path),
          ease: EASING.out,
        }}
        onAnimationComplete={() => {
          setSettled(true);
          onSettled?.();
        }}
      />
    </g>
  );
}

/**
 * A path from the previous result, fading out. Reduced motion omits it.
 *
 * @param props - Geometry and the reduced-motion flag.
 * @returns A muted path, or null when motion is reduced.
 * Side effects: none beyond the opacity tween.
 */
export function DepartingPath({ placed, reduced }: { placed: PlacedFlow; reduced: boolean }) {
  if (reduced) return null;
  return (
    <motion.path
      d={placed.d}
      data-departing="true"
      data-flow-key={placed.key}
      fill="none"
      stroke="var(--muted)"
      strokeWidth={placed.width}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
      initial={{ opacity: 0.7 }}
      animate={{ opacity: 0 }}
      transition={{ duration: DURATION.morph, ease: EASING.out }}
    />
  );
}
