/**
 * @module
 * A short "still working" trail for Claude and CREAO.
 *
 * The steps are caller-supplied sentences. This component does not invent a
 * balance, a run id, or a completed agent status.
 */
"use client";

import { useReducedMotion } from "framer-motion";

/**
 * Shimmer and step ticks while a request or a recovery chip is open.
 *
 * @param props - Whether the trail is active, a label, and the step sentences.
 * @returns The trail, or nothing when it is idle.
 * Side effects: a CSS shimmer. Reduced motion shows the steps without motion.
 */
export function ThinkingTrail({
  active,
  label,
  steps,
}: {
  active: boolean;
  label: string;
  steps: readonly string[];
}) {
  const reduce = useReducedMotion();
  if (!active) return null;
  return (
    <div className="mt-3" role="status" aria-live="polite" data-testid="thinking-trail">
      <p className="text-sm font-medium text-ink">{label}</p>
      <div
        className={`mt-2 h-1.5 overflow-hidden rounded-full bg-line ${reduce ? "" : "thinking-shimmer"}`}
      />
      <ol className="mt-2 space-y-1">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-2 text-sm text-muted">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full bg-forest ${reduce ? "" : "thinking-tick"}`}
              style={reduce ? undefined : { animationDelay: `${index * 180}ms` }}
            />
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}
