/**
 * @module
 * Capital-flow diagram. Sources, checkout, and later movements from one
 * published candidate. Stroke width follows the published cents.
 * A locked node is excluded, and a later path never uses the checkout treatment.
 */
"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { motion } from "framer-motion";
import type {
  FundingAnalysis,
  FundingAnalysisNode,
  FundingFlow,
} from "@/lib/contracts/fundingAnalysis";
import { jeronimoPersona } from "@/lib/demo/jeronimo/fixture";
import { candidateTitle, plainSentence } from "@/components/jeronimo/state/plainCopy";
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
import { formatCents, formatScenarioDate, phaseLabel } from "@/components/jeronimo/motion/format";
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
  const [settledIds, setSettledIds] = useState<ReadonlySet<string>>(new Set());
  const [settledFor, setSettledFor] = useState(layoutKey);
  const [budgetSettled, setBudgetSettled] = useState(false);
  const [budgetFor, setBudgetFor] = useState(layoutKey);
  if (seenKey !== layoutKey) {
    setSeenKey(layoutKey);
    setCursor(0);
  }
  if (settledFor !== layoutKey) {
    setSettledFor(layoutKey);
    setSettledIds(new Set());
  }
  if (budgetFor !== layoutKey) {
    setBudgetFor(layoutKey);
    setBudgetSettled(false);
  }

  function markSettled(id: string) {
    setSettledIds((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });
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
  const activeNodeIds = new Set([
    ...layout.flows.flatMap((flow) => [flow.flow.fromNode, flow.flow.toNode]),
    ...layout.chipFlows.flatMap((flow) => [flow.fromNode, flow.toNode]),
  ]);
  const visibleNodes = layout.nodes.filter(
    (placed) => placed.node.locked || activeNodeIds.has(placed.node.id),
  );
  const instant = reduced || !animate;
  const settleCount = visibleNodes.length + layout.flows.length;
  useEffect(() => {
    if (instant) return;
    const budgetMs = Math.ceil((DURATION.path + DURATION.fast + 0.4) * 1000);
    const timer = window.setTimeout(() => setBudgetSettled(true), budgetMs);
    return () => window.clearTimeout(timer);
  }, [instant, layoutKey]);
  const settled = instant || settleCount === 0 || budgetSettled || settledIds.size >= settleCount;
  const visibleNames = new Map(
    layout.nodes.map((placed) => [placed.node.id, visibleNodeName(placed.node, analysis)]),
  );
  const spokenNames = new Map(
    layout.nodes.map((placed) => [placed.node.id, spokenNodeName(placed.node, analysis)]),
  );
  const sourceXs = layout.nodes
    .filter((placed) => placed.column === "source")
    .map((placed) => placed.x);
  const sourceLabelX =
    sourceXs.length === 0
      ? DIAGRAM.colX.source
      : (Math.min(...sourceXs) + Math.max(...sourceXs)) / 2;

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      data-testid="capital-flow"
      data-settled={settled ? "true" : "false"}
      data-tone={layout.tone}
      data-emphasis={
        layout.tone === "recommended"
          ? "recommended"
          : layout.tone === "needs_approval"
            ? "needs-approval"
            : "none"
      }
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink"
      onKeyDown={onKeyDown}
    >
      <div className="shrink-0 px-4 sm:px-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          Funding movement
        </p>
        <h2 id={headingId} className="mt-1 text-lg font-semibold tracking-tight">
          Where the money moves
        </h2>
        {candidate ? <p className="mt-1 text-sm text-ink">{candidateTitle(candidate)}</p> : null}
        {diagramMessage(layout.tone) ? (
          <p className="mt-1 text-sm text-muted">{diagramMessage(layout.tone)}</p>
        ) : null}
        <p data-testid="flow-legend" className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className="text-forest">Solid green = paid at checkout today</span>
          <span className="text-copper">Dashed copper = paid back later, on the date shown</span>
        </p>
        {layout.tone === "infeasible"
          ? (candidate
              ? candidate.rejectionReasons
              : analysis.candidates.flatMap((item) => item.rejectionReasons)
            ).map((reason) => (
              <p key={`${reason.code}:${reason.text}`} className="mt-2 text-sm text-ink">
                {plainSentence(reason.text)}
              </p>
            ))
          : null}
      </div>
      <div
        className="relative mx-2 sm:mx-4"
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
            data-diagram-header="true"
            x={sourceLabelX}
            y={28}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="12"
          >
            Sources
          </text>
          <text
            data-diagram-header="true"
            x={DIAGRAM.colX.checkout}
            y={28}
            textAnchor="middle"
            fill="var(--forest)"
            fontSize="12"
          >
            At checkout
          </text>
          <text
            data-diagram-header="true"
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
              key={`${layoutKey}:${placed.key}`}
              placed={placed}
              tone={layout.tone}
              reduced={reduced}
              animate={animate}
              onSettled={() => markSettled(`flow:${placed.key}`)}
            />
          ))}
          {layout.flows.map((placed) => {
            const label = formatCents(placed.flow.amountCents);
            const boxWidth = Math.max(44, label.length * 7.2);
            const boxHeight = 16;
            return (
              <g key={`amount:${placed.key}`}>
                <rect
                  x={placed.midX - boxWidth / 2}
                  y={placed.midY - boxHeight / 2}
                  width={boxWidth}
                  height={boxHeight}
                  rx={3}
                  fill="var(--surface)"
                />
                <text
                  data-flow-amount={placed.key}
                  x={placed.midX}
                  y={placed.midY}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--ink)"
                  fontSize="12"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
        {visibleNodes.map((placed, index) => (
          <NodeButton
            key={`${layoutKey}:${placed.node.id}`}
            placed={placed}
            layoutWidth={layout.width}
            layoutHeight={layout.height}
            selected={selected?.type === "node" && selected.id === placed.node.id}
            active={activeNodeIds.has(placed.node.id)}
            dim={!placed.node.locked && !activeNodeIds.has(placed.node.id)}
            tabIndex={cursor === index ? 0 : -1}
            roving={index}
            instant={instant}
            caption={visibleNames.get(placed.node.id) ?? placed.node.label}
            detail={nodeDetail(placed.node, analysis)}
            spoken={spokenNames.get(placed.node.id) ?? placed.node.label}
            onSettled={() => markSettled(`node:${placed.node.id}`)}
            onChoose={() => choose({ type: "node", id: placed.node.id }, index)}
          />
        ))}
      </div>
      {layout.flows.length > 0 || layout.chipFlows.length > 0 ? (
        <FlowLedger
          flows={layout.flows}
          chipFlows={layout.chipFlows}
          nodesById={nodesById}
          statementDate={statementDue(analysis)}
          visibleNames={visibleNames}
          spokenNames={spokenNames}
          selectedId={selected?.type === "flow" ? selected.id : null}
          cursor={cursor}
          nodeCount={visibleNodes.length}
          onChoose={(flowId, roving) => choose({ type: "flow", id: flowId }, roving)}
        />
      ) : null}
      {layout.excludedFlows.some((item) => item.reason === "checkout-sale") ? (
        <p className="px-4 pb-1 text-sm text-muted sm:px-5" data-testid="checkout-sale-excluded">
          A sale is not drawn at checkout.
        </p>
      ) : null}
      <div className="mt-auto">
        <FlowInspector
          selection={selected}
          node={selectedNode}
          placed={selectedFlow}
          candidate={candidate}
        />
      </div>
    </section>
  );
}

function NodeButton({
  placed,
  layoutWidth,
  layoutHeight,
  selected,
  active,
  dim,
  tabIndex,
  roving,
  instant,
  caption,
  detail,
  spoken,
  onSettled,
  onChoose,
}: {
  placed: PlacedNode;
  layoutWidth: number;
  layoutHeight: number;
  selected: boolean;
  active: boolean;
  dim: boolean;
  tabIndex: number;
  roving: number;
  instant: boolean;
  /** Visible card title. Long merchant names are shortened here. */
  caption: string;
  /** Second line under the title. Null keeps the balance alone. */
  detail: string | null;
  /** Accessible name. The full merchant fits here when the card uses the short label. */
  spoken: string;
  onSettled: () => void;
  onChoose: () => void;
}) {
  const node = placed.node;
  const locked = node.locked;
  const amount = locked ? "Excluded" : formatCents(node.balanceCents);
  return (
    <motion.button
      type="button"
      data-node-id={node.id}
      data-locked={locked ? "true" : "false"}
      data-column={placed.column}
      data-roving={roving}
      aria-pressed={selected}
      aria-label={locked ? `${spoken}, protected, excluded from funding` : spoken}
      tabIndex={tabIndex}
      onClick={onChoose}
      initial={instant ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{
        duration: motionSeconds(instant, DURATION.fast),
        delay: motionSeconds(instant, roving * 0.025),
      }}
      onAnimationComplete={onSettled}
      style={nodeBox(placed, layoutWidth, layoutHeight)}
      className={nodeClass(locked, active, selected, dim)}
      data-dimmed={dim ? "true" : "false"}
    >
      <span className="flex items-center gap-1.5">
        {locked ? <LockIcon /> : null}
        <span className="truncate text-sm font-medium leading-tight">{caption}</span>
      </span>
      <span className="truncate font-mono text-[11px] tabular-nums leading-tight">
        {detail ? `${detail} · ${amount}` : amount}
      </span>
    </motion.button>
  );
}

function FlowButton({
  placed,
  source,
  name,
  selected,
  tabIndex,
  roving,
  onChoose,
}: {
  placed: PlacedFlow;
  source: string;
  name: string;
  selected: boolean;
  tabIndex: number;
  roving: number;
  onChoose: () => void;
}) {
  const later = placed.flow.phase === "later";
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
      className={`rounded-full border bg-surface px-2 py-1 text-left text-[11px] leading-tight text-ink ${
        later ? "border-copper" : "border-forest"
      } ${selected ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : ""}`}
    >
      <span className="block font-medium">
        {source} · {phaseLabel(placed.flow.phase, placed.flow.date)}
      </span>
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

function nodeClass(locked: boolean, active: boolean, selected: boolean, dim: boolean): string {
  const base =
    "absolute z-10 flex flex-col justify-center overflow-hidden rounded-2xl border px-2 text-left";
  if (locked) {
    return `${base} border-dashed border-muted/60 bg-canvas text-muted ${selected ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : ""}`;
  }
  if (dim) return `${base} border-line bg-canvas text-muted opacity-50`;
  if (selected) return `${base} border-ink bg-surface text-ink`;
  if (active) return `${base} border-forest/70 bg-surface text-ink`;
  return `${base} border-line bg-surface text-ink`;
}

function statementDue(analysis: FundingAnalysis): string | null {
  const marker = analysis.timeline.markers.find(
    (item) => item.kind === "statement" && item.amountCents === analysis.purchaseAmountCents,
  );
  return marker ? formatScenarioDate(marker.date) : null;
}

const HOLDING_WORD: Record<string, string> = {
  stock: "stock",
  etf: "ETF",
  bond: "bond",
  crypto: "crypto",
};

function merchantStatement(node: FundingAnalysisNode, analysis: FundingAnalysis): boolean {
  return node.kind === "statement" && node.label === analysis.merchant;
}

function visibleNodeName(node: FundingAnalysisNode, analysis: FundingAnalysis): string {
  if (merchantStatement(node, analysis)) return "Card statement";
  if (node.kind === "purchase") return purchaseCaption(node.label);
  return holdingCaption(node);
}

function spokenNodeName(node: FundingAnalysisNode, analysis: FundingAnalysis): string {
  if (merchantStatement(node, analysis)) {
    const due = statementDue(analysis);
    return due ? `Card statement (${due})` : "Card statement";
  }
  if (node.kind === "purchase") return node.label;
  return visibleNodeName(node, analysis);
}

/** Visible purchase title. The full merchant stays on the accessible name. */
function purchaseCaption(label: string): string {
  if (label === "BJ's Restaurant & Brewhouse") return "BJ's Brewhouse";
  return label;
}

function nodeDetail(node: FundingAnalysisNode, analysis: FundingAnalysis): string | null {
  if (!merchantStatement(node, analysis)) return null;
  return statementDue(analysis);
}

function holdingCaption(node: FundingAnalysisNode): string {
  if (node.kind !== "holding") return node.label;
  const holding = jeronimoPersona.holdings.find((item) => item.id === node.id);
  const word = holding ? HOLDING_WORD[holding.assetKind] : undefined;
  if (!word) return node.label;
  return `${node.label} (${word})`;
}

function FlowLedger({
  flows,
  chipFlows,
  nodesById,
  statementDate,
  visibleNames,
  spokenNames,
  selectedId,
  cursor,
  nodeCount,
  onChoose,
}: {
  flows: PlacedFlow[];
  chipFlows: FundingFlow[];
  nodesById: Map<string, FundingAnalysis["nodes"][number]>;
  statementDate: string | null;
  visibleNames: Map<string, string>;
  spokenNames: Map<string, string>;
  selectedId: string | null;
  cursor: number;
  nodeCount: number;
  onChoose: (flowId: string, roving: number) => void;
}) {
  const later = flows.filter((placed) => placed.flow.phase === "later");
  const checkout = flows.filter((placed) => placed.flow.phase !== "later");
  const laterListed = chipFlows.filter((flow) => flow.phase === "later");
  const total =
    later.reduce((sum, placed) => sum + placed.flow.amountCents, 0) +
    laterListed.reduce((sum, flow) => sum + flow.amountCents, 0);
  return (
    <div className="shrink-0 px-4 sm:px-5" data-testid="flow-labels">
      {later.length > 0 || laterListed.length > 0 ? (
        <div data-testid="later-funding">
          <p className="text-sm text-ink">
            Later funding totals{" "}
            <span className="font-mono tabular-nums">{formatCents(total)}</span>
            <span className="text-xs text-muted">
              {statementDate
                ? `. The card statement is due ${statementDate}.`
                : ". Published movements after checkout."}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {later.map((placed) => (
              <FlowButton
                key={placed.key}
                placed={placed}
                source={visibleNames.get(placed.flow.fromNode) ?? "Source"}
                name={flowAccessibleName(placed.flow, nodesById, spokenNames)}
                selected={selectedId === placed.key}
                tabIndex={cursor === nodeCount + flows.indexOf(placed) ? 0 : -1}
                roving={nodeCount + flows.indexOf(placed)}
                onChoose={() => onChoose(placed.key, nodeCount + flows.indexOf(placed))}
              />
            ))}
            {laterListed.map((flow) => (
              <span
                key={flow.id}
                data-flow-key={flow.id}
                data-chip-only="true"
                className="rounded-full border border-copper bg-surface px-2 py-1 text-left text-[11px] leading-tight text-ink"
              >
                <span className="block font-medium">
                  {visibleNames.get(flow.fromNode) ?? "Source"} to{" "}
                  {spokenNames.get(flow.toNode) ?? "Destination"} ·{" "}
                  {phaseLabel(flow.phase, flow.date)}
                </span>
                <span className="block font-mono tabular-nums">
                  {formatCents(flow.amountCents)}
                </span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {checkout.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {checkout.map((placed) => (
            <FlowButton
              key={placed.key}
              placed={placed}
              source={visibleNames.get(placed.flow.fromNode) ?? "Source"}
              name={flowAccessibleName(placed.flow, nodesById, spokenNames)}
              selected={selectedId === placed.key}
              tabIndex={cursor === nodeCount + flows.indexOf(placed) ? 0 : -1}
              roving={nodeCount + flows.indexOf(placed)}
              onChoose={() => onChoose(placed.key, nodeCount + flows.indexOf(placed))}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
