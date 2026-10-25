/**
 * @module
 * Layout for the forecast chart.
 * Points are published days. The path between them is visual. A readout never
 * converts a pixel back into cents, and an empty plan lane stays empty.
 */
import type { FundingAnalysisDay, FundingAnalysisTimeline } from "@/lib/contracts/fundingAnalysis";

/** Maximum plotted days. Extra days are dropped, never averaged into a new balance. */
export const TIMELINE_POINT_CAP = 60;

const CHART = {
  width: 720,
  height: 220,
  left: 16,
  right: 704,
  top: 20,
  bottom: 176,
} as const;

/** One published day on one lane. Null means that lane did not publish the date. */
export interface LaneDay {
  date: string;
  checkingCents: number | null;
  savingsCents: number | null;
}

/** Plotted chart. `withPlan` is null when the analysis published no plan lane. */
export interface TimelineChart {
  width: number;
  height: number;
  dates: string[];
  baseline: LaneDay[];
  withPurchase: LaneDay[];
  withPlan: LaneDay[] | null;
  floorCents: number;
  floorY: number;
  baselinePath: string;
  purchasePath: string;
  planPath: string | null;
  points: TimelinePoint[];
}

/** A date the pointer can scrub. Balances are the published cents, or null. */
export interface TimelinePoint {
  date: string;
  x: number;
  baselineY: number | null;
  purchaseY: number | null;
  planY: number | null;
  baseline: LaneDay;
  withPurchase: LaneDay;
  withPlan: LaneDay | null;
  purchaseBelowFloor: boolean;
}

/**
 * Keeps at most `cap` published dates.
 *
 * @param dates - Sorted or unsorted `YYYY-MM-DD` values.
 * @param required - Dates that stay when the series is longer than the cap, such as markers.
 * @param cap - Maximum number of dates. Defaults to 60.
 * @returns Sorted unique dates. The first and last published dates stay when the cap allows.
 * Side effects: none. This does not invent a day or a balance.
 */
export function capDates(
  dates: readonly string[],
  required: readonly string[] = [],
  cap = TIMELINE_POINT_CAP,
): string[] {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length <= cap) return sorted;
  const chosen = new Set<string>();
  const add = (date: string | undefined) => {
    if (!date || !sorted.includes(date) || chosen.size >= cap) return;
    chosen.add(date);
  };
  add(sorted[0]);
  add(sorted[sorted.length - 1]);
  for (const date of required) add(date);
  const rest = sorted.filter((date) => !chosen.has(date));
  const slots = cap - chosen.size;
  if (slots > 0) {
    const step = rest.length / slots;
    for (let index = 0; index < slots; index += 1) {
      add(rest[Math.min(rest.length - 1, Math.floor(index * step))]);
    }
  }
  return sorted.filter((date) => chosen.has(date));
}

function dayMap(days: readonly FundingAnalysisDay[]): Map<string, FundingAnalysisDay> {
  return new Map(days.map((day) => [day.date, day]));
}

function align(dates: readonly string[], days: readonly FundingAnalysisDay[]): LaneDay[] {
  const published = dayMap(days);
  return dates.map((date) => {
    const day = published.get(date);
    if (!day) return { date, checkingCents: null, savingsCents: null };
    return {
      date,
      checkingCents: day.checkingClosingCents,
      savingsCents: day.savingsClosingCents,
    };
  });
}

function xAt(index: number, count: number): number {
  if (count <= 1) return (CHART.left + CHART.right) / 2;
  return CHART.left + (index / (count - 1)) * (CHART.right - CHART.left);
}

function yAt(cents: number, low: number, high: number): number {
  const span = high - low || 1;
  const ratio = (cents - low) / span;
  return CHART.bottom - ratio * (CHART.bottom - CHART.top);
}

function pathFor(
  days: readonly LaneDay[],
  xs: readonly number[],
  low: number,
  high: number,
): string {
  let drawing = false;
  let path = "";
  days.forEach((day, index) => {
    if (day.checkingCents === null) {
      drawing = false;
      return;
    }
    const x = xs[index] ?? 0;
    const command = drawing ? "L" : "M";
    path += `${command}${x.toFixed(1)} ${yAt(day.checkingCents, low, high).toFixed(1)}`;
    drawing = true;
  });
  return path;
}

/**
 * Builds the SVG layout from published lanes.
 *
 * @param timeline - `baseline`, `withPurchase`, and `withPlan` from one analysis.
 * @param requiredDates - Marker or violation dates to keep when the cap applies.
 * @returns Chart geometry. `planPath` is null when `withPlan` is empty.
 * Side effects: none. Missing lane days stay null. They are not filled from a neighbor.
 */
export function buildTimeline(
  timeline: FundingAnalysisTimeline,
  requiredDates: readonly string[] = [],
): TimelineChart {
  const published = [
    ...timeline.baseline.map((day) => day.date),
    ...timeline.withPurchase.map((day) => day.date),
    ...timeline.withPlan.map((day) => day.date),
  ];
  const dates = capDates(published, requiredDates);
  const baseline = align(dates, timeline.baseline);
  const withPurchase = align(dates, timeline.withPurchase);
  const planPublished = timeline.withPlan.length > 0;
  const withPlan = planPublished ? align(dates, timeline.withPlan) : null;
  const checking = [timeline.checkingFloorCents, ...baseline, ...withPurchase, ...(withPlan ?? [])]
    .map((value) => (typeof value === "number" ? value : value.checkingCents))
    .filter((value): value is number => value !== null);
  const lowRaw = Math.min(...checking);
  const highRaw = Math.max(...checking);
  const pad = Math.max(1, Math.round((highRaw - lowRaw) * 0.08));
  const low = lowRaw - pad;
  const high = highRaw + pad;
  const xs = dates.map((_, index) => xAt(index, dates.length));
  const points: TimelinePoint[] = dates.map((date, index) => {
    const purchase = withPurchase[index];
    const plan = withPlan?.[index] ?? null;
    const base = baseline[index];
    return {
      date,
      x: xs[index] ?? 0,
      baselineY: base?.checkingCents === null || !base ? null : yAt(base.checkingCents, low, high),
      purchaseY:
        purchase?.checkingCents === null || !purchase
          ? null
          : yAt(purchase.checkingCents, low, high),
      planY: plan?.checkingCents === null || !plan ? null : yAt(plan.checkingCents, low, high),
      baseline: base ?? { date, checkingCents: null, savingsCents: null },
      withPurchase: purchase ?? { date, checkingCents: null, savingsCents: null },
      withPlan: plan,
      purchaseBelowFloor:
        purchase?.checkingCents !== null &&
        purchase?.checkingCents !== undefined &&
        purchase.checkingCents < timeline.checkingFloorCents,
    };
  });
  return {
    width: CHART.width,
    height: CHART.height,
    dates,
    baseline,
    withPurchase,
    withPlan,
    floorCents: timeline.checkingFloorCents,
    floorY: yAt(timeline.checkingFloorCents, low, high),
    baselinePath: pathFor(baseline, xs, low, high),
    purchasePath: pathFor(withPurchase, xs, low, high),
    planPath: withPlan ? pathFor(withPlan, xs, low, high) : null,
    points,
  };
}
