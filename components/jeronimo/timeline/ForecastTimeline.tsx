/**
 * @module
 * Three published checking lanes, a floor line, and a scrub of those cents.
 * An empty `withPlan` is a caption. It is not drawn as a third line.
 */
"use client";

import { useState } from "react";
import type { KeyboardEvent } from "react";
import { motion } from "framer-motion";
import type { FundingAnalysis, FundingAnalysisStatus } from "@/lib/contracts/fundingAnalysis";
import { buildTimeline } from "@/components/jeronimo/timeline/geometry";
import type { LaneDay } from "@/components/jeronimo/timeline/geometry";
import { formatCents, formatScenarioDate } from "@/components/jeronimo/motion/format";
import { DURATION, EASING, motionSeconds } from "@/components/jeronimo/motion/tokens";
import { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";

/** Props for `ForecastTimeline`. */
export interface ForecastTimelineProps {
  /** Engine result. The chart does not recompute a closing balance. */
  analysis: FundingAnalysis;
  /**
   * When false, paths render in their final shape.
   * Reduced motion also skips the morph.
   */
  animate?: boolean;
  /** Called with the published `YYYY-MM-DD` when the scrub moves. */
  onScrub?: (date: string) => void;
}

/**
 * Sentence above the chart.
 *
 * @param status - Published analysis status.
 * @param planDrawn - True when `withPlan` has at least one day.
 * @returns Infeasible copy when the plan lane is empty. Needs-approval copy does not say funded.
 * Side effects: none.
 */
function timelineCaption(status: FundingAnalysisStatus, planDrawn: boolean): string {
  if (!planDrawn || status === "infeasible") {
    return "No feasible funding strategy under these constraints.";
  }
  if (status === "needs_approval") return "This plan needs approval before anything moves.";
  return "The lines are the published checking balances.";
}

function laneText(label: string, day: LaneDay | null): string {
  if (!day || day.checkingCents === null || day.savingsCents === null) {
    return `${label} not published`;
  }
  return `${label} checking ${formatCents(day.checkingCents)}, savings ${formatCents(day.savingsCents)}`;
}

/**
 * Forecast chart for one analysis.
 *
 * @param props - The published analysis and whether the paths may morph.
 * @returns An SVG chart and a readout of the scrubbed day's published cents.
 * Side effects: hover and keyboard move the readout. Reduced motion snaps the paths.
 * `onScrub` reports the published date. It does not report an interpolated balance.
 */
export function ForecastTimeline({ analysis, animate = true, onScrub }: ForecastTimelineProps) {
  const reduced = usePrefersReducedMotion();
  const instant = reduced || !animate;
  const markerDates = [
    ...analysis.timeline.markers.map((marker) => marker.date),
    ...analysis.candidates.flatMap((candidate) =>
      candidate.floorViolations.map((violation) => violation.date),
    ),
  ];
  const chart = buildTimeline(analysis.timeline, markerDates);
  const [cursor, setCursor] = useState(0);
  const safeCursor = chart.points.length === 0 ? 0 : Math.min(cursor, chart.points.length - 1);
  if (safeCursor !== cursor) setCursor(safeCursor);
  const point = chart.points[safeCursor];
  const planDrawn = chart.planPath !== null;
  const duration = motionSeconds(instant, DURATION.morph);

  function choose(index: number) {
    const next = Math.max(0, Math.min(chart.points.length - 1, index));
    setCursor(next);
    const date = chart.points[next]?.date;
    if (date) onScrub?.(date);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (chart.points.length === 0) return;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      choose(safeCursor + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      choose(safeCursor - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      choose(0);
    } else if (event.key === "End") {
      event.preventDefault();
      choose(chart.points.length - 1);
    }
  }

  const markers = analysis.timeline.markers.filter(
    (marker) =>
      chart.dates.includes(marker.date) &&
      (marker.kind === "paycheck" || marker.kind === "statement" || marker.kind === "bill"),
  );

  return (
    <section data-testid="forecast-timeline" data-plan={planDrawn ? "present" : "absent"}>
      <p className="text-sm text-ink">{timelineCaption(analysis.status, planDrawn)}</p>
      <div
        role="group"
        aria-label="Forecast days"
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="mt-3 outline-none focus-visible:ring-2 focus-visible:ring-forest"
      >
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          className="h-auto w-full"
          role="img"
          aria-label="Checking forecast"
        >
          <line
            data-floor="checking"
            x1={16}
            x2={704}
            y1={chart.floorY}
            y2={chart.floorY}
            className="stroke-muted"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <TimelinePath
            lane="baseline"
            d={chart.baselinePath}
            duration={duration}
            className="stroke-muted"
          />
          <TimelinePath
            lane="with-purchase"
            d={chart.purchasePath}
            duration={duration}
            className="stroke-copper"
          />
          {chart.planPath ? (
            <TimelinePath
              lane="with-plan"
              d={chart.planPath}
              duration={duration}
              className="stroke-forest"
            />
          ) : null}
          {chart.points.map((item, index) => (
            <g key={item.date}>
              {item.purchaseBelowFloor && item.purchaseY !== null ? (
                <circle
                  data-violation={item.date}
                  cx={item.x}
                  cy={item.purchaseY}
                  r={4}
                  className="fill-copper"
                />
              ) : null}
              <circle
                data-date={item.date}
                data-active={index === safeCursor ? "true" : "false"}
                cx={item.x}
                cy={chart.height - 16}
                r={8}
                className={index === safeCursor ? "fill-forest" : "fill-line"}
                onMouseEnter={() => choose(index)}
              />
            </g>
          ))}
          {markers.map((marker) => {
            const plotted = chart.points.find((item) => item.date === marker.date);
            if (!plotted) return null;
            return (
              <text
                key={marker.id}
                data-marker={marker.kind}
                x={plotted.x}
                y={12}
                textAnchor="middle"
                className="fill-muted text-[10px]"
              >
                {marker.kind === "paycheck" ? "Pay" : marker.kind === "bill" ? "Bill" : "Stmt"}
              </text>
            );
          })}
        </svg>
      </div>
      {point ? (
        <p aria-live="polite" className="mt-2 text-sm text-ink" data-testid="timeline-readout">
          {formatScenarioDate(point.date)}. {laneText("Baseline", point.baseline)}.{" "}
          {laneText("With purchase", point.withPurchase)}.{" "}
          {planDrawn ? laneText("With plan", point.withPlan) : "With plan not published"}.
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted" data-testid="timeline-readout">
          No forecast days were published.
        </p>
      )}
    </section>
  );
}

function TimelinePath({
  lane,
  d,
  duration,
  className,
}: {
  lane: string;
  d: string;
  duration: number;
  className: string;
}) {
  return (
    <motion.path
      data-lane={lane}
      d={d}
      initial={false}
      animate={{ d }}
      transition={{ duration, ease: EASING.out }}
      fill="none"
      strokeWidth={2}
      className={className}
    />
  );
}
