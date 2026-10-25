/**
 * @module
 * Funding composition diagram. Paths show a proposal moving toward the goal.
 */
"use client";

import { motion, useReducedMotion } from "framer-motion";
import { usd } from "@/components/capital-studio/money";
import type { StudioSource, StudioStrategy } from "@/lib/demo/capitalStudio/types";

const KIND_COLOR: Record<StudioSource["kind"], string> = {
  checking: "var(--forest)",
  savings: "var(--forest)",
  crypto: "var(--copper)",
  security: "var(--ink)",
  credit: "var(--copper)",
};

/**
 * Draws the selected strategy as sources flowing into the goal.
 *
 * @param props - The selected strategy and the goal in cents. `onSelectSource` opens that slice.
 * @returns The diagram. Amounts come from the strategy. An unfunded strategy shows the shortfall.
 * Side effects: none beyond the click handler.
 */
export function FundingDiagram({
  strategy,
  goalCents,
  onSelectSource,
  lockedNote = null,
}: {
  strategy: StudioStrategy | null;
  goalCents: number;
  onSelectSource: (sourceId: string) => void;
  /** Plain sentence when a locked holding was removed from this mix. Null when nothing was removed. */
  lockedNote?: string | null;
}) {
  const reduce = useReducedMotion();
  const duration = reduce ? 0 : 0.45;
  const sources = strategy?.sources ?? [];
  const funded = strategy?.funded === true;
  return (
    <div
      className="relative grid h-full min-h-0 grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)_minmax(11rem,14rem)] gap-3"
      data-testid="funding-diagram"
      data-funded={funded ? "true" : "false"}
    >
      <ul className="flex h-full min-h-0 flex-col justify-center gap-2">
        {sources.map((source) => (
          <li key={source.id}>
            <button
              type="button"
              className="w-full rounded-2xl border border-line bg-surface px-3 py-2 text-left hover:border-forest focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              onClick={() => onSelectSource(source.id)}
              data-testid="source-node"
              data-source={source.sourceId}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium text-ink">{source.label}</span>
                <span
                  className="font-mono text-sm tabular-nums text-ink"
                  data-testid="source-amount"
                >
                  {usd(source.amountCents)}
                </span>
              </span>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-canvas">
                <motion.span
                  className="block h-full rounded-full"
                  style={{ background: KIND_COLOR[source.kind] }}
                  initial={reduce ? false : { width: 0 }}
                  animate={{
                    width: `${goalCents > 0 ? Math.min(100, (source.amountCents / goalCents) * 100) : 0}%`,
                  }}
                  transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
                />
              </span>
            </button>
          </li>
        ))}
        {lockedNote ? (
          <li>
            <p
              className="rounded-2xl border border-ink bg-canvas px-3 py-2 text-sm font-medium text-ink"
              data-testid="locked-out"
            >
              {lockedNote}
            </p>
          </li>
        ) : null}
      </ul>
      <svg
        className="h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {sources.map((source, index) => {
          const y = sources.length === 1 ? 50 : (index + 0.5) * (100 / sources.length);
          const width = 1.25 + (goalCents > 0 ? (source.amountCents / goalCents) * 5 : 1);
          return (
            <motion.path
              key={source.id}
              d={`M 2 ${y} C 40 ${y}, 60 50, 98 50`}
              fill="none"
              stroke={KIND_COLOR[source.kind]}
              strokeWidth={width}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              initial={reduce ? false : { pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: funded ? 0.85 : 0.35 }}
              transition={{ duration, delay: reduce ? 0 : index * 0.04 }}
            />
          );
        })}
      </svg>
      <div className="flex h-full items-center">
        <div
          className={`w-full rounded-3xl border px-4 py-5 text-center ${
            funded ? "border-forest bg-surface" : "border-copper bg-surface"
          }`}
          data-testid="goal-node"
        >
          <p className="text-sm font-medium uppercase tracking-wide text-muted">Goal</p>
          <p
            className="mt-1 font-serif text-3xl font-semibold tabular-nums text-ink"
            data-testid="goal-amount"
          >
            {usd(goalCents)}
          </p>
          <p className="mt-2 text-sm text-ink" data-testid="goal-state">
            {funded ? "Proposed mix covers the goal" : "Does not fund the goal"}
          </p>
          {strategy && !funded ? (
            <p className="mt-1 text-sm text-copper">Short {usd(strategy.shortfallCents)}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
