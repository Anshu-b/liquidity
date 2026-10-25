/**
 * @module
 * Horizontal cost bars for plans that published a total.
 * Length is proportional to modeled cost. The dollar label is the engine figure.
 * Bars are the final length on first paint. Reduced motion does not change them.
 */
"use client";

import type { ExplainChartModel } from "@/components/jeronimo/explain/model";

/** Props for `CostChart`. */
export interface CostChartProps {
  chart: ExplainChartModel;
}

/**
 * Labeled cost chart.
 *
 * @param props - Chart model. Callers omit the chart when it is null.
 * @returns Title, plan axis, bars, and a modeled-cost axis.
 * Side effects: none. Bar length is not animated, so a growing bar is not mistaken for a new total.
 */
export function CostChart({ chart }: CostChartProps) {
  return (
    <section
      aria-labelledby="explain-chart-title"
      data-testid="explain-cost-chart"
      className="rounded-xl border border-line bg-surface px-3 py-3"
    >
      <h3 id="explain-chart-title" className="text-sm font-medium text-ink">
        {chart.title}
      </h3>
      <p data-testid="explain-cost-y-axis" className="mt-2 text-sm text-muted">
        {chart.yAxis}
      </p>
      <ul className="mt-1 flex flex-col gap-2">
        {chart.bars.map((bar) => (
          <li key={bar.id}>
            <p className="text-sm text-ink">{bar.name}</p>
            <div className="mt-1 flex items-center gap-3">
              <div className="h-2.5 min-w-0 flex-1 rounded-full bg-line" aria-hidden="true">
                <div
                  data-testid="explain-cost-bar"
                  className={`h-2.5 rounded-full ${bar.chosen ? "bg-forest" : "bg-copper"}`}
                  style={{ width: `${bar.share * 100}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-sm whitespace-nowrap text-ink tabular-nums">
                {bar.costLabel}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p data-testid="explain-cost-x-axis" className="mt-2 text-sm text-muted">
        {chart.xAxis}
      </p>
      {chart.omittedCount > 0 ? (
        <p className="mt-1 text-sm text-muted">
          {chart.omittedCount === 1
            ? "One plan has no modeled cost, so it is not on this chart."
            : `${chart.omittedCount} plans have no modeled cost, so they are not on this chart.`}
        </p>
      ) : null}
    </section>
  );
}
