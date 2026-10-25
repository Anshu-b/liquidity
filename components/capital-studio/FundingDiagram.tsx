/**
 * @module
 * Funding composition diagram. Each slice is one continuous path from its card to the goal.
 */
"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { composeDiagram, type DiagramRow } from "@/components/capital-studio/diagramModel";
import { usdWhole } from "@/components/capital-studio/money";
import type { StudioDiagramNode, StudioStrategy } from "@/lib/demo/capitalStudio/types";

const KIND_COLOR: Record<DiagramRow["kind"], string> = {
  checking: "var(--forest)",
  savings: "var(--forest)",
  crypto: "var(--copper)",
  security: "var(--ink)",
  credit: "var(--copper)",
  equity: "var(--muted)",
};

type Anchor = {
  id: string;
  sourceId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: string;
};

type Frame = {
  width: number;
  height: number;
  anchors: Anchor[];
};

/**
 * Stroke width in CSS pixels for one funding slice.
 *
 * @param amountCents - Slice size in cents. Negative values are treated as zero.
 * @param goalCents - Goal in cents. Zero or negative yields the minimum width.
 * @returns A width from 2 to 8 CSS pixels, linear in the slice's share of the goal.
 * Failure: none. It does not throw.
 */
export function flowWidth(amountCents: number, goalCents: number): number {
  const share = goalCents > 0 ? Math.min(1, Math.max(0, amountCents / goalCents)) : 0;
  return 2 + share * 6;
}

/**
 * One cubic from a source anchor to the goal anchor.
 *
 * @param x1 - Source card's right edge, in CSS pixels inside the diagram.
 * @param y1 - Source card's vertical center.
 * @param x2 - Goal card's left edge.
 * @param y2 - Goal card's vertical center.
 * @returns An SVG path. The start point is (x1, y1) and the end point is (x2, y2).
 * Failure: none. It does not throw.
 */
export function fundingPath(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${px(x1)} ${px(y1)} C ${px(mid)} ${px(y1)}, ${px(mid)} ${px(y2)}, ${px(x2)} ${px(y2)}`;
}

function px(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}

function sameFrame(current: Frame | null, next: Frame): boolean {
  if (!current || current.anchors.length !== next.anchors.length) return false;
  if (Math.abs(current.width - next.width) > 0.5 || Math.abs(current.height - next.height) > 0.5) {
    return false;
  }
  return current.anchors.every((anchor, index) => {
    const other = next.anchors[index];
    if (!other || anchor.id !== other.id) return false;
    return (
      Math.abs(anchor.x1 - other.x1) <= 0.5 &&
      Math.abs(anchor.y1 - other.y1) <= 0.5 &&
      Math.abs(anchor.x2 - other.x2) <= 0.5 &&
      Math.abs(anchor.y2 - other.y2) <= 0.5 &&
      Math.abs(anchor.width - other.width) <= 0.05
    );
  });
}

/**
 * Draws the selected strategy as sources flowing into the goal.
 *
 * @param props - The selected strategy and the goal in cents. `onSelectSource` opens that slice.
 * @returns The diagram. Amounts come from the strategy. An unfunded strategy shows the shortfall.
 * Side effects: measures card positions and redraws paths when the diagram resizes.
 */
export function FundingDiagram({
  strategy,
  nodes,
  goalCents,
  onSelectSource,
  proposalNote = null,
}: {
  strategy: StudioStrategy | null;
  /** Every asset. The selected strategy decides which rows flow. */
  nodes: readonly StudioDiagramNode[];
  goalCents: number;
  onSelectSource: (sourceId: string) => void;
  /** Sentence attached to the goal, such as the proposal disclaimer. */
  proposalNote?: string | null;
}) {
  const reduce = useReducedMotion();
  const rows = useMemo(() => composeDiagram(nodes, strategy), [nodes, strategy]);
  const flowing = useMemo(() => rows.filter((row) => row.flowCents !== null), [rows]);
  const funded = strategy?.funded === true;
  const rootRef = useRef<HTMLDivElement>(null);
  const goalRef = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [frame, setFrame] = useState<Frame | null>(null);
  const sourceKey = rows.map((row) => `${row.id}:${row.flowCents ?? "idle"}`).join("|");

  useLayoutEffect(() => {
    const root = rootRef.current;
    const goal = goalRef.current;
    if (!root || !goal) return;
    const apply = () => {
      const rootBox = root.getBoundingClientRect();
      const goalBox = goal.getBoundingClientRect();
      const anchors: Anchor[] = [];
      for (const row of flowing) {
        const button = buttons.current.get(row.id);
        if (!button || row.flowCents === null) continue;
        const box = button.getBoundingClientRect();
        anchors.push({
          id: row.id,
          sourceId: row.id,
          x1: box.right - rootBox.left,
          y1: box.top + box.height / 2 - rootBox.top,
          x2: goalBox.left - rootBox.left,
          y2: goalBox.top + goalBox.height / 2 - rootBox.top,
          width: flowWidth(row.flowCents, goalCents),
          color: KIND_COLOR[row.kind],
        });
      }
      const next = { width: rootBox.width, height: rootBox.height, anchors };
      setFrame((current) => (sameFrame(current, next) ? current : next));
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(root);
    observer.observe(goal);
    for (const button of buttons.current.values()) observer.observe(button);
    return () => observer.disconnect();
  }, [sourceKey, goalCents, flowing]);

  return (
    <div
      ref={rootRef}
      className="relative w-full"
      data-testid="funding-diagram"
      data-funded={funded ? "true" : "false"}
    >
      <div className="grid w-full grid-cols-[minmax(22rem,26rem)_minmax(4rem,1fr)_minmax(12rem,16rem)] items-center gap-3">
        <ul className="col-start-1 flex min-h-0 flex-col justify-center gap-0.5">
          {rows.map((row) => {
            const flowingRow = row.flowCents !== null;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  ref={(node) => {
                    if (node) buttons.current.set(row.id, node);
                    else buttons.current.delete(row.id);
                  }}
                  className={`w-full rounded-xl border px-3 py-0.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                    flowingRow
                      ? "border-line bg-surface hover:border-forest"
                      : "border-line bg-canvas"
                  }`}
                  onClick={() => {
                    if (row.actionId) onSelectSource(row.actionId);
                  }}
                  data-testid="source-node"
                  data-source={row.id}
                  data-flowing={flowingRow ? "true" : "false"}
                  data-flow-cents={flowingRow ? String(row.flowCents) : undefined}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span
                      className={`text-sm font-medium ${flowingRow ? "text-ink" : "text-muted"}`}
                      data-testid="source-label"
                    >
                      {row.label}
                    </span>
                    <span
                      className={`shrink-0 font-mono text-sm tabular-nums ${
                        flowingRow ? "text-ink" : "text-muted"
                      }`}
                      data-testid="source-amount"
                    >
                      {flowingRow
                        ? usdWhole(row.flowCents ?? 0)
                        : `${usdWhole(row.balanceCents)} · ${row.reason}`}
                    </span>
                  </span>
                  {flowingRow && row.context ? (
                    <span
                      className="mt-0.5 block text-sm leading-snug text-ink"
                      data-testid="source-context"
                    >
                      {row.context}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="col-start-2 h-full" aria-hidden="true" />
        <div className="col-start-3 flex items-start">
          <div
            ref={goalRef}
            className={`w-full rounded-3xl border px-4 py-2 text-center ${
              funded ? "border-forest bg-surface" : "border-copper bg-surface"
            }`}
            data-testid="goal-node"
          >
            <p className="text-sm font-medium uppercase tracking-wide text-muted">Goal</p>
            <p
              className="mt-1 font-serif text-3xl font-semibold tabular-nums text-ink"
              data-testid="goal-amount"
            >
              {usdWhole(goalCents)}
            </p>
            <p className="mt-2 text-sm text-ink" data-testid="goal-state">
              {funded ? "Proposed mix covers the goal" : "Does not fund the goal"}
            </p>
            {strategy && !funded ? (
              <p className="mt-1 text-sm text-copper">Short {usdWhole(strategy.shortfallCents)}</p>
            ) : null}
            {proposalNote ? (
              <p className="mt-2 text-sm leading-snug text-muted">{proposalNote}</p>
            ) : null}
          </div>
        </div>
      </div>
      {frame && frame.width > 0 && frame.height > 0 ? (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          width={frame.width}
          height={frame.height}
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          aria-hidden="true"
          data-testid="funding-paths"
        >
          {frame.anchors.map((anchor, index) => (
            <FlowPath
              key={anchor.id}
              d={fundingPath(anchor.x1, anchor.y1, anchor.x2, anchor.y2)}
              color={anchor.color}
              width={anchor.width}
              reduce={reduce === true}
              delay={index * 0.04}
              sourceId={anchor.sourceId}
            />
          ))}
        </svg>
      ) : null}
    </div>
  );
}

function FlowPath({
  d,
  color,
  width,
  reduce,
  delay,
  sourceId,
}: {
  d: string;
  color: string;
  width: number;
  reduce: boolean;
  delay: number;
  sourceId: string;
}) {
  const ref = useRef<SVGPathElement>(null);
  const [length, setLength] = useState(0);
  useLayoutEffect(() => {
    setLength(ref.current?.getTotalLength() ?? 0);
  }, [d]);
  const draw = !reduce && length > 0;
  return (
    <motion.path
      ref={ref}
      d={d}
      data-testid="funding-path"
      data-source={sourceId}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={draw ? `${length} ${length}` : undefined}
      initial={draw ? { strokeDashoffset: length } : false}
      animate={{ strokeDashoffset: 0 }}
      transition={{ duration: draw ? 0.45 : 0, delay: draw ? delay : 0, ease: [0.22, 1, 0.36, 1] }}
    />
  );
}
