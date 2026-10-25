/**
 * @module
 * Capital-flow diagram. Sources, checkout, and later movements from one
 * published candidate. Stroke width follows the published cents.
 * A locked node is excluded, and a later path never uses the checkout treatment.
 */
"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { motion } from "framer-motion";
import type { FundingAnalysis, FundingFlow } from "@/lib/contracts/fundingAnalysis";
import { FlowInspector } from "@/components/jeronimo/flow/FlowInspector";
import { DepartingPath, FlowPath } from "@/components/jeronimo/flow/FlowPath";
import { LockIcon } from "@/components/jeronimo/flow/LockIcon";
import {
  DIAGRAM,
  flowAccessibleName,
  layoutCapitalFlow,
  placeDepartingFlows,
} from "@/components/jeronimo/flow/layout";
import type { FlowSelection, PlacedFlow, PlacedNode } from "@/components/jeronimo/flow/layout";
import { formatCents, phaseLabel } from "@/components/jeronimo/motion/format";
import { DURATION, motionSeconds } from "@/components/jeronimo/motion/tokens";
import { diagramMessage, resolveCandidate } from "@/components/jeronimo/motion/truth";
import { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";

/** Props for `CapitalFlowDiagram`. */
export interface CapitalFlowDiagramProps {
  /** Engine result. The diagram does not recompute it. */
  analysis: FundingAnalysis;
  /**
   * Candidate to draw. Omit to draw `recommendedCandidateId`.
   * Pass null to draw nodes without paths.
   * An infeasible candidate is muted and is never marked recommended.
   */
  candidateId?: string | null;
  /** Controlled selection. Omit to let the diagram hold the selection. */
  selection?: FlowSelection | null;
  /** Called with the next selection, or null when the choice toggles off or Escape is pressed. */
  onSelect?: (selection: FlowSelection | null) => void;
  /** Paths from the previous recommendation that should fade out. */
  departingFlows?: readonly FundingFlow[];
  /**
   * When false, paths render in their final state.
   * Reduced motion also skips the draw.
   */
  animate?: boolean;
}

/**
 * Interactive funding diagram.
 *
 * @param props - The published analysis, the candidate to draw, and selection callbacks.
 * @returns The diagram and an inspector. Infeasible results do not use the recommended emphasis.
 * Side effects: selection state when uncontrolled, and a short path draw unless motion is reduced.
 */
export function CapitalFlowDiagram({
  analysis,
  candidateId,
  selection,
  onSelect,
  departingFlows,
  animate = true,
}: CapitalFlowDiagramProps) {
  const reduced = usePrefersReducedMotion();
  const headingId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const layout = useMemo(() => layoutCapitalFlow(analysis, candidateId), [analysis, candidateId]);
  const departing = useMemo(
    () => placeDepartingFlows(departingFlows ?? [], layout),
    [departingFlows, layout],
  );
  const candidate = resolveCandidate(analysis, candidateId);
  const nodesById = useMemo(
    () => new Map(layout.nodes.map((placed) => [placed.node.id, placed.node])),
    [layout.nodes],
  );
  const items = useMemo<FlowSelection[]>(
    () => [
      ...layout.nodes.map((placed) => ({ type: "node" as const, id: placed.node.id })),
      ...layout.flows.map((placed) => ({ type: "flow" as const, id: placed.key })),
    ],
    [layout.flows, layout.nodes],
  );
  const layoutKey = [
    analysis.status,
    String(analysis.timeline.withPlan.length),
    candidate?.id ?? "",
    layout.flows.map((flow) => flow.key).join("|"),
  ].join(":");
  const [cursor, setCursor] = useState(0);
  const [seenKey, setSeenKey] = useState(layoutKey);
  const [uncontrolled, setUncontrolled] = useState<FlowSelection | null>(null);
  if (seenKey !== layoutKey) {
    setSeenKey(layoutKey);
    setCursor(0);
  }
  const selected = selection !== undefined ? selection : uncontrolled;

  function commit(next: FlowSelection | null) {
    if (selection === undefined) setUncontrolled(next);
    onSelect?.(next);
  }

  function choose(next: FlowSelection, index: number) {
    setCursor(index);
    const same = selected?.type === next.type && selected.id === next.id;
    commit(same ? null : next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      commit(null);
      return;
    }
    if (items.length === 0) return;
    if (
      event.key !== "ArrowRight" &&
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    let next = cursor;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = Math.min(items.length - 1, cursor + 1);
    else next = Math.max(0, cursor - 1);
    setCursor(next);
    sectionRef.current?.querySelector<HTMLElement>(`[data-roving="${next}"]`)?.focus();
  }

  const selectedNode = selected?.type === "node" ? (nodesById.get(selected.id) ?? null) : null;
  const selectedFlow =
    selected?.type === "flow"
      ? (layout.flows.find((flow) => flow.key === selected.id) ?? null)
      : null;
  const activeNodeIds = new Set(
    layout.flows.flatMap((flow) => [flow.flow.fromNode, flow.flow.toNode]),
  );
  const instant = reduced || !animate;

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      data-testid="capital-flow"
      data-tone={layout.tone}
      data-emphasis={
        layout.tone === "recommended"
          ? "recommended"
          : layout.tone === "needs_approval"
            ? "needs-approval"
            : "none"
      }
      className="overflow-hidden rounded-2xl border border-line bg-surface text-ink"
      onKeyDown={onKeyDown}
    >
      <div className="px-4 pt-4 sm:px-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          Funding movement
        </p>
        <h2 id={headingId} className="mt-1 text-lg font-semibold tracking-tight">
          Where the money moves
        </h2>
        {candidate?.label ? <p className="mt-1 text-sm text-ink">{candidate.label}</p> : null}
        <p className="mt-1 text-sm text-muted">{diagramMessage(layout.tone)}</p>
        {layout.tone === "infeasible"
          ? (candidate
              ? candidate.rejectionReasons
              : analysis.candidates.flatMap((item) => item.rejectionReasons)
            ).map((reason) => (
              <p key={`${reason.code}:${reason.text}`} className="mt-2 text-sm text-ink">
                {reason.text}
              </p>
            ))
          : null}
      </div>
      <div
        className="relative mx-2 mt-3 sm:mx-4"
        style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
        role="group"
        aria-label="Funding sources, checkout, and later movements"
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <text
            x={DIAGRAM.colX.source}
            y={28}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="12"
          >
            Sources
          </text>
          <text
            x={DIAGRAM.colX.checkout}
            y={28}
            textAnchor="middle"
            fill="var(--forest)"
            fontSize="12"
          >
            At checkout
          </text>
          <text
            x={DIAGRAM.colX.later}
            y={28}
            textAnchor="middle"
            fill="var(--copper)"
            fontSize="12"
          >
            Later
          </text>
          {departing.map((placed) => (
            <DepartingPath key={`departing:${placed.key}`} placed={placed} reduced={instant} />
          ))}
          {layout.flows.map((placed) => (
            <FlowPath
              key={placed.key}
              placed={placed}
              tone={layout.tone}
              reduced={reduced}
              animate={animate}
            />
          ))}
        </svg>
        {layout.nodes.map((placed, index) => (
          <NodeButton
            key={placed.node.id}
            placed={placed}
            layoutWidth={layout.width}
            layoutHeight={layout.height}
            selected={selected?.type === "node" && selected.id === placed.node.id}
            active={activeNodeIds.has(placed.node.id)}
            tabIndex={cursor === index ? 0 : -1}
            roving={index}
            instant={instant}
            onChoose={() => choose({ type: "node", id: placed.node.id }, index)}
          />
        ))}
        {layout.flows.map((placed, index) => {
          const roving = layout.nodes.length + index;
          return (
            <FlowButton
              key={placed.key}
              placed={placed}
              layoutWidth={layout.width}
              layoutHeight={layout.height}
              name={flowAccessibleName(placed.flow, nodesById)}
              selected={selected?.type === "flow" && selected.id === placed.key}
              tabIndex={cursor === roving ? 0 : -1}
              roving={roving}
              onChoose={() => choose({ type: "flow", id: placed.key }, roving)}
            />
          );
        })}
      </div>
      {layout.excludedFlows.some((item) => item.reason === "locked") ? (
        <p className="px-4 text-sm text-muted sm:px-5" data-testid="excluded-flows">
          Protected sources are excluded. Paths that touch them are not drawn.
        </p>
      ) : null}
      {layout.excludedFlows.some((item) => item.reason === "checkout-sale") ? (
        <p className="px-4 pb-1 text-sm text-muted sm:px-5" data-testid="checkout-sale-excluded">
          A sale is not drawn at checkout.
        </p>
      ) : null}
      {layout.excludedFlows.length === 0 ? <div className="h-2" /> : null}
      <FlowInspector
        selection={selected}
        node={selectedNode}
        placed={selectedFlow}
        candidate={candidate}
      />
    </section>
  );
}

function NodeButton({
  placed,
  layoutWidth,
  layoutHeight,
  selected,
  active,
  tabIndex,
  roving,
  instant,
  onChoose,
}: {
  placed: PlacedNode;
  layoutWidth: number;
  layoutHeight: number;
  selected: boolean;
  active: boolean;
  tabIndex: number;
  roving: number;
  instant: boolean;
  onChoose: () => void;
}) {
  const node = placed.node;
  const locked = node.locked;
  return (
    <motion.button
      type="button"
      data-node-id={node.id}
      data-locked={locked ? "true" : "false"}
      data-column={placed.column}
      data-roving={roving}
      aria-pressed={selected}
      aria-label={locked ? `${node.label}, protected, excluded from funding` : node.label}
      tabIndex={tabIndex}
      onClick={onChoose}
      initial={instant ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{
        duration: motionSeconds(instant, DURATION.fast),
        delay: motionSeconds(instant, roving * 0.025),
      }}
      style={nodeBox(placed, layoutWidth, layoutHeight)}
      className={nodeClass(locked, active, selected)}
    >
      <span className="flex items-center gap-1.5">
        {locked ? <LockIcon /> : null}
        <span className="truncate text-sm font-medium">{node.label}</span>
      </span>
      <span className="truncate text-[11px] text-muted">
        {locked ? "Excluded" : columnCaption(placed.column)}
      </span>
      <span className="truncate font-mono text-[11px] tabular-nums">
        {formatCents(node.balanceCents)}
      </span>
    </motion.button>
  );
}

function FlowButton({
  placed,
  layoutWidth,
  layoutHeight,
  name,
  selected,
  tabIndex,
  roving,
  onChoose,
}: {
  placed: PlacedFlow;
  layoutWidth: number;
  layoutHeight: number;
  name: string;
  selected: boolean;
  tabIndex: number;
  roving: number;
  onChoose: () => void;
}) {
  const later = placed.flow.phase === "later";
  const style: CSSProperties = {
    left: `${(placed.midX / layoutWidth) * 100}%`,
    top: `${(placed.midY / layoutHeight) * 100}%`,
    transform: "translate(-50%, -50%)",
  };
  return (
    <button
      type="button"
      data-flow-key={placed.key}
      data-phase={placed.flow.phase}
      data-roving={roving}
      aria-pressed={selected}
      aria-label={name}
      tabIndex={tabIndex}
      onClick={onChoose}
      style={style}
      className={`absolute z-10 max-w-[46%] rounded-full border bg-surface px-2 py-1 text-left text-[11px] leading-tight text-ink ${
        later ? "border-copper" : "border-forest"
      } ${selected ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : ""}`}
    >
      <span className="block font-medium">{phaseLabel(placed.flow.phase, placed.flow.date)}</span>
      <span className="block font-mono tabular-nums">{formatCents(placed.flow.amountCents)}</span>
    </button>
  );
}

function nodeBox(placed: PlacedNode, layoutWidth: number, layoutHeight: number): CSSProperties {
  return {
    left: `${((placed.x - DIAGRAM.nodeW / 2) / layoutWidth) * 100}%`,
    top: `${((placed.y - DIAGRAM.nodeH / 2) / layoutHeight) * 100}%`,
    width: `${(DIAGRAM.nodeW / layoutWidth) * 100}%`,
    height: `${(DIAGRAM.nodeH / layoutHeight) * 100}%`,
  };
}

function nodeClass(locked: boolean, active: boolean, selected: boolean): string {
  const base =
    "absolute z-10 flex flex-col justify-center overflow-hidden rounded-2xl border px-2.5 text-left";
  if (locked) {
    return `${base} border-dashed border-muted/60 bg-canvas text-muted ${selected ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : ""}`;
  }
  if (selected) return `${base} border-ink bg-surface text-ink`;
  if (active) return `${base} border-forest/70 bg-surface text-ink`;
  return `${base} border-line bg-surface text-ink`;
}

function columnCaption(column: PlacedNode["column"]): string {
  if (column === "checkout") return "At checkout";
  if (column === "later") return "Later";
  return "Source";
}
