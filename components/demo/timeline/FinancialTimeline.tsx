/**
 * @module
 * Three-lane forecast drawn only from preview rows.
 * Pixel positions are layout. Closing cents are not recomputed here.
 */
"use client";

import { useState } from "react";
import { formatUsd, cents } from "@/lib/contracts";
import type { ScenarioImpact, ScenarioMarker } from "@/lib/contracts";
import { MorphFrame } from "@/components/motion";
import { eyebrowClass } from "@/components/demo/chrome";
import { selectForecastAccount } from "@/components/demo/timeline/series";

const WIDTH = 720;
const HEIGHT = 280;
const PAD = { left: 76, right: 20, top: 22, bottom: 36 };

/**
 * Interactive forecast for one preview response.
 *
 * @param props - The server preview, the account being drawn, and the handlers.
 * @returns The chart, a marker list, and a data table of the same points.
 * Side effects: none beyond the account and marker controls.
 */
export function FinancialTimeline({
  impact,
  account,
  onAccount,
  busy,
}: {
  impact: ScenarioImpact;
  account: "checking" | "savings";
  onAccount: (account: "checking" | "savings") => void;
  busy: boolean;
}) {
  const [markerId, setMarkerId] = useState<string | null>(null);
  const floor =
    account === "savings" ? impact.reserves.savingsFloorCents : impact.reserves.checkingFloorCents;
  const series = [
    lane("baseline", "Baseline", impact.lanes.baseline, account, impact.reserves, false),
    lane("disrupted", "Disrupted", impact.lanes.disrupted, account, impact.reserves, true),
    impact.lanes.optimized
      ? lane("optimized", "Optimized", impact.lanes.optimized, account, impact.reserves, false)
      : null,
  ].filter((item): item is ChartLane => item !== null);
  const points = series.flatMap((item) => item.points);
  const amounts = points.map((point) => point.amountCents);
  const lowest = Math.min(0, floor, ...amounts);
  const highest = Math.max(floor, 1, ...amounts);
  const dates = [...new Set(points.map((point) => point.date))].sort();
  const selected = impact.markers.find((marker) => marker.id === markerId) ?? null;
  const xFor = (date: string) => {
    const index = Math.max(0, dates.indexOf(date));
    const span = Math.max(dates.length - 1, 1);
    return PAD.left + (index / span) * (WIDTH - PAD.left - PAD.right);
  };
  const yFor = (amount: number) => {
    const span = Math.max(highest - lowest, 1);
    return PAD.top + (1 - (amount - lowest) / span) * (HEIGHT - PAD.top - PAD.bottom);
  };
  const ticks = [lowest, 0, floor, highest].filter(
    (value, index, all) => all.indexOf(value) === index,
  );

  return (
    <section
      className="overflow-hidden rounded-2xl border border-line bg-ink text-canvas"
      aria-labelledby="timeline-heading"
      data-testid="financial-timeline"
      aria-busy={busy}
    >
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-4 sm:px-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-mint">
            Predicted, not confirmed
          </p>
          <h3 id="timeline-heading" className="mt-1 text-lg font-semibold tracking-tight">
            Financial timeline
          </h3>
          <p className="mt-1 text-xs text-canvas/70" data-testid="preview-version">
            As of {impact.asOfDate} · snapshot v{impact.snapshotVersion} ·{" "}
            {impact.previewHorizonDays} days · hash {impact.scenarioHash}
          </p>
        </div>
        <fieldset className="flex gap-2">
          <legend className="sr-only">Account</legend>
          {(["checking", "savings"] as const).map((value) => (
            <label
              key={value}
              className={`cursor-pointer rounded-full px-3 py-1 text-sm ${
                account === value ? "bg-mint text-ink" : "border border-white/20 text-canvas"
              }`}
            >
              <input
                type="radio"
                name="timeline-account"
                className="sr-only"
                checked={account === value}
                onChange={() => onAccount(value)}
                data-testid={`timeline-account-${value}`}
              />
              {value === "checking" ? "Checking" : "Savings"}
            </label>
          ))}
        </fieldset>
      </div>
      <MorphFrame>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-labelledby="timeline-heading"
          className="w-full"
        >
          <title>
            {account === "checking" ? "Checking" : "Savings"} forecast. Baseline, disrupted, and
            optimized lanes against the reserve floor.
          </title>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={yFor(tick)}
                y2={yFor(tick)}
                className={tick === floor ? "stroke-copper" : "stroke-white/15"}
                strokeDasharray={tick === floor ? "4 4" : undefined}
                strokeWidth={tick === floor ? 1.5 : 1}
              />
              <text
                x={PAD.left - 8}
                y={yFor(tick) + 4}
                textAnchor="end"
                className="fill-canvas/70 text-[11px]"
              >
                {tick === floor ? `Floor ${formatUsd(cents(tick))}` : formatUsd(cents(tick))}
              </text>
            </g>
          ))}
          {series.map((item) => (
            <g key={item.id} data-testid={`timeline-lane-${item.id}`}>
              <path
                d={linePath(item.points, xFor, yFor)}
                fill="none"
                strokeWidth="2.5"
                strokeDasharray={item.dashed ? "6 4" : undefined}
                className={item.className}
              />
              {item.points
                .filter((point) => point.belowFloor || point.amountCents < 0)
                .map((point) => (
                  <circle
                    key={`${item.id}-${point.date}`}
                    cx={xFor(point.date)}
                    cy={yFor(point.amountCents)}
                    r="3.5"
                    className="fill-copper stroke-ink"
                    strokeWidth="1"
                  >
                    <title>
                      {point.date} {formatUsd(cents(point.amountCents))} below the{" "}
                      {formatUsd(cents(point.floorCents))} reserve
                    </title>
                  </circle>
                ))}
            </g>
          ))}
          {impact.markers
            .filter((marker) => dates.includes(marker.date))
            .map((marker) => (
              <circle
                key={marker.id}
                cx={xFor(marker.date)}
                cy={PAD.top - 6}
                r="3"
                className="fill-mint"
              >
                <title>
                  {marker.date} {marker.title} {formatUsd(cents(marker.amountCents))}
                </title>
              </circle>
            ))}
        </svg>
      </MorphFrame>
      <div className="flex flex-wrap gap-3 px-4 pb-3 text-xs text-canvas/80 sm:px-5">
        <span>Baseline · solid light line</span>
        <span>Disrupted · dashed copper, no new funding</span>
        <span>
          {impact.lanes.optimized
            ? "Optimized · solid mint, feasible plan"
            : "Optimized · unavailable"}
        </span>
        <span>Copper dots · below reserve or negative</span>
      </div>
      {!impact.lanes.optimized ? (
        <p
          className="mx-4 mb-3 rounded-xl bg-copper/20 px-3 py-2 text-sm sm:mx-5"
          data-testid="timeline-unavailable"
          role="status"
        >
          No feasible strategy under these constraints. The disrupted line is not a repair.
        </p>
      ) : null}
      <div className="grid gap-3 border-t border-white/10 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <MarkerList
          markers={impact.markers.filter((marker) => dates.includes(marker.date))}
          selectedId={markerId}
          onSelect={setMarkerId}
        />
        <p className="text-sm text-canvas/80">
          {selected
            ? `${selected.date}: ${selected.title}, ${formatUsd(cents(selected.amountCents))}, ${selected.verification}. ${selected.planId ? `Plan ${selected.planId}.` : "Not a stored plan."}`
            : "Choose a marker for the date, amount, and verification."}
        </p>
      </div>
      <details className="border-t border-white/10 px-4 py-3 text-sm text-canvas/80 sm:px-5">
        <summary className={eyebrowClass + " cursor-pointer text-mint"}>
          Every forecast point
        </summary>
        <table className="mt-3 w-full text-left text-xs">
          <caption className="sr-only">Closing balances from the preview, in dollars</caption>
          <thead>
            <tr>
              <th>Date</th>
              <th>Lane</th>
              <th>Close</th>
              <th>Reserve</th>
            </tr>
          </thead>
          <tbody>
            {series.flatMap((item) =>
              item.points.map((point) => (
                <tr key={`${item.id}-${point.date}`}>
                  <td>{point.date}</td>
                  <td>{item.label}</td>
                  <td>{formatUsd(cents(point.amountCents))}</td>
                  <td>{formatUsd(cents(point.floorCents))}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function MarkerList({
  markers,
  selectedId,
  onSelect,
}: {
  markers: ScenarioMarker[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="flex max-h-36 flex-wrap gap-2 overflow-auto">
      {markers.map((marker) => (
        <li key={marker.id}>
          <button
            type="button"
            className={`rounded-full px-2 py-1 text-left text-xs ${
              selectedId === marker.id ? "bg-mint text-ink" : "bg-white/10 text-canvas"
            }`}
            onClick={() => onSelect(marker.id)}
          >
            {marker.date} {marker.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

interface ChartLane {
  id: string;
  label: string;
  dashed: boolean;
  className: string;
  points: { date: string; amountCents: number; floorCents: number; belowFloor: boolean }[];
}

function lane(
  id: string,
  label: string,
  rows: ScenarioImpact["lanes"]["baseline"],
  account: "checking" | "savings",
  reserves: ScenarioImpact["reserves"],
  dashed: boolean,
): ChartLane {
  return {
    id,
    label,
    dashed,
    className:
      id === "disrupted" ? "stroke-copper" : id === "optimized" ? "stroke-mint" : "stroke-canvas",
    points: rows.map((row) => selectForecastAccount(row, account, reserves)),
  };
}

function linePath(
  points: { date: string; amountCents: number }[],
  xFor: (date: string) => number,
  yFor: (amount: number) => number,
): string {
  return points
    .map(
      (point, index) => `${index === 0 ? "M" : "L"} ${xFor(point.date)} ${yFor(point.amountCents)}`,
    )
    .join(" ");
}
