/**
 * @module
 * Donut and bars for the portfolio book.
 *
 * Widths come from integer basis points. Reduced motion paints the final
 * shape. Colors are the existing brand tokens.
 */
"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { PortfolioAssetClass } from "@/components/demo/portfolio/model";

const COLOR: Record<PortfolioAssetClass, string> = {
  cash: "var(--forest)",
  etf: "var(--ink)",
  stock: "var(--copper)",
  crypto: "var(--mint)",
  bond: "var(--muted)",
};

const LABEL: Record<PortfolioAssetClass, string> = {
  cash: "Cash",
  etf: "ETFs",
  stock: "Stocks",
  crypto: "Crypto",
  bond: "Bonds",
};

/** One class slice. `weightBps` is the share of the book. 10,000 is the whole book. */
export interface AllocationSlice {
  assetClass: PortfolioAssetClass;
  marketValueCents: number;
  weightBps: number;
}

/**
 * Allocation donut and a bar for each class.
 *
 * @param props - Slices from the engine. An empty list renders nothing.
 * @returns The chart. It does not compute weights.
 * Side effects: a short entrance. `prefers-reduced-motion` skips it.
 */
export function AllocationChart({ slices }: { slices: readonly AllocationSlice[] }) {
  const reduce = useReducedMotion();
  if (slices.length === 0) return null;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const arcs = slices.reduce<
    { assetClass: AllocationSlice["assetClass"]; length: number; start: number }[]
  >((rows, slice) => {
    const start = rows.reduce((sum, row) => sum + row.length, 0);
    const length = (slice.weightBps / 10_000) * circumference;
    return [...rows, { assetClass: slice.assetClass, length, start }];
  }, []);
  return (
    <div className="grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center">
      <svg
        viewBox="0 0 120 120"
        className="mx-auto h-36 w-36"
        role="img"
        aria-label="Allocation by asset class"
      >
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--line)" strokeWidth="14" />
        {arcs.map((arc) => (
          <motion.circle
            key={arc.assetClass}
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={COLOR[arc.assetClass]}
            strokeWidth="14"
            strokeLinecap="butt"
            transform="rotate(-90 60 60)"
            strokeDashoffset={-arc.start}
            initial={reduce ? false : { strokeDasharray: `0 ${circumference}` }}
            animate={{ strokeDasharray: `${arc.length} ${circumference - arc.length}` }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </svg>
      <ul className="space-y-2">
        {slices.map((slice) => (
          <li key={slice.assetClass}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink">{LABEL[slice.assetClass]}</span>
              <span className="font-mono tabular-nums text-muted">
                {(slice.weightBps / 100).toFixed(2)}%
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
              <motion.div
                className="h-full rounded-full"
                style={{ background: COLOR[slice.assetClass] }}
                initial={reduce ? false : { width: 0 }}
                animate={{ width: `${slice.weightBps / 100}%` }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { LABEL as ALLOCATION_LABEL };
