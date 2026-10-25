/**
 * @module
 * Pixel layout for the capital-flow diagram.
 *
 * Positions are presentation. A locked node drops every path that touches it.
 * Later movements use a lower gutter so they do not read as checkout.
 */
import type {
  FundingAnalysis,
  FundingAnalysisNode,
  FundingFlow,
} from "@/lib/contracts/fundingAnalysis";
import { formatCents } from "@/components/jeronimo/motion/format";
import type { DiagramTone } from "@/components/jeronimo/motion/truth";
import { diagramTone, resolveCandidate } from "@/components/jeronimo/motion/truth";

/** SVG geometry. Width and node size are pixels in the viewBox, not cents. */
export const DIAGRAM = {
  width: 960,
  nodeW: 168,
  nodeH: 64,
  top: 78,
  gap: 88,
  gutter: 64,
  colX: { source: 116, checkout: 480, later: 844 },
  /**
   * Second source column, in viewBox pixels.
   * The first four sources stay in the left lane. The rest use this lane
   * so eight sources do not stack past the viewport.
   */
  sourceLane: 300,
  /** Sources in the first lane before the next one starts. */
  sourceLaneSize: 4,
} as const;

/** Stroke width in viewBox pixels. */
export const FLOW_STROKE_MIN = 1.75;
export const FLOW_STROKE_MAX = 7;

const SOURCE_KINDS = new Set(["checking", "savings", "card", "holding", "credit_line", "paycheck"]);
const KIND_RANK = [
  "checking",
  "savings",
  "card",
  "holding",
  "credit_line",
  "paycheck",
  "purchase",
  "statement",
  "bill",
];

/** Why a published flow is left off the diagram. */
export type FlowExclusion = "locked" | "checkout-sale" | "unresolved";

/** A flow the diagram refused to draw. */
export interface ExcludedFlow {
  flow: FundingFlow;
  reason: FlowExclusion;
}

/** A selected node or path. A path id is the published flow id. */
export type FlowSelection = { type: "node"; id: string } | { type: "flow"; id: string };

/**
 * Stable identity for a published flow.
 *
 * @param flow - The movement to identify.
 * @returns The engine flow id.
 * Side effects: none.
 */
export function flowKey(flow: FundingFlow): string {
  return flow.id;
}

/** Column a node occupies. */
export type FlowColumn = "source" | "checkout" | "later";

/** A node plus its viewBox center. */
export interface PlacedNode {
  node: FundingAnalysisNode;
  column: FlowColumn;
  /** ViewBox x of the node center. */
  x: number;
  /** ViewBox y of the node center. */
  y: number;
}

/** A drawable path. */
export interface PlacedFlow {
  key: string;
  flow: FundingFlow;
  d: string;
  /** Stroke width in viewBox pixels, scaled from the published cents. */
  width: number;
  midX: number;
  midY: number;
  /** True when the curve uses the lower gutter instead of the checkout band. */
  gutter: boolean;
}

/** Everything the SVG needs for one candidate. */
export interface DiagramLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  flows: PlacedFlow[];
  /** Published flows dropped because a node is locked, a sale was marked checkout, or an endpoint is missing. */
  excludedFlows: ExcludedFlow[];
  tone: DiagramTone;
}

/**
 * Maps a published amount onto a stroke width.
 *
 * @param amountCents - Cents on this path.
 * @param maxAmountCents - Largest cents among the paths being drawn.
 * @returns A width from `FLOW_STROKE_MIN` through `FLOW_STROKE_MAX`. Non-positive amounts use the minimum.
 * Side effects: none.
 */
export function flowStrokeWidth(amountCents: number, maxAmountCents: number): number {
  if (amountCents <= 0 || maxAmountCents <= 0) return FLOW_STROKE_MIN;
  const t = Math.min(1, amountCents / maxAmountCents);
  return FLOW_STROKE_MIN + t * (FLOW_STROKE_MAX - FLOW_STROKE_MIN);
}

/**
 * Lays out one candidate.
 *
 * @param analysis - Published analysis. Balances are not recomputed.
 * @param candidateId - Candidate to draw. Omit for the recommended id. Null draws nodes only.
 * @returns ViewBox geometry. Locked paths and checkout sales are listed in `excludedFlows` and are not drawn.
 * Side effects: none.
 */
export function layoutCapitalFlow(
  analysis: FundingAnalysis,
  candidateId?: string | null,
): DiagramLayout {
  const candidate = resolveCandidate(analysis, candidateId);
  const tone = diagramTone(analysis, candidate);
  const published = candidate?.flows ?? [];
  const nodesById = new Map(analysis.nodes.map((node) => [node.id, node]));
  const drawable: FundingFlow[] = [];
  const excludedFlows: ExcludedFlow[] = [];
  for (const flow of published) {
    const reason = exclusionReason(flow, nodesById);
    if (reason === null) drawable.push(flow);
    else excludedFlows.push({ flow, reason });
  }
  const placedNodes = placeNodes(analysis.nodes, drawable);
  const height = diagramHeight(placedNodes, drawable);
  const maxAmount = drawable.reduce((max, flow) => Math.max(max, flow.amountCents), 0);
  const flows = placeFlows(drawable, placedNodes, height, maxAmount);
  return {
    width: DIAGRAM.width,
    height,
    nodes: placedNodes,
    flows,
    excludedFlows,
    tone,
  };
}

/**
 * Places extra paths, such as movements that just disappeared, on an existing layout.
 *
 * @param flows - Published flows to fade. Locked and unresolved flows are skipped.
 * @param layout - The current diagram layout. Node positions come from here.
 * @returns Path geometry. An empty input returns an empty list.
 * Side effects: none.
 */
export function placeDepartingFlows(
  flows: readonly FundingFlow[],
  layout: DiagramLayout,
): PlacedFlow[] {
  const nodesById = new Map(layout.nodes.map((placed) => [placed.node.id, placed.node]));
  const drawable = flows.filter((flow) => exclusionReason(flow, nodesById) === null);
  const maxAmount = drawable.reduce((max, flow) => Math.max(max, flow.amountCents), 0);
  return placeFlows(drawable, layout.nodes, layout.height, maxAmount);
}

/**
 * Accessible name for a path.
 *
 * @param flow - The published movement.
 * @param nodes - Nodes keyed by id.
 * @returns A sentence that says "At checkout" or "Later, on {date}, not at checkout", plus the amount and the endpoints.
 * Side effects: none. Formatting throws if `amountCents` is not a safe integer.
 */
export function flowAccessibleName(
  flow: FundingFlow,
  nodes: ReadonlyMap<string, FundingAnalysisNode>,
): string {
  const from = nodes.get(flow.fromNode)?.label ?? flow.fromNode;
  const to = nodes.get(flow.toNode)?.label ?? flow.toNode;
  const amount = formatCents(flow.amountCents);
  if (flow.phase === "checkout") {
    return `At checkout, ${amount} from ${from} to ${to} on ${flow.date}`;
  }
  return `Later, on ${flow.date}, not at checkout, ${amount} from ${from} to ${to}`;
}

function exclusionReason(
  flow: FundingFlow,
  nodes: ReadonlyMap<string, FundingAnalysisNode>,
): FlowExclusion | null {
  if (!Number.isSafeInteger(flow.amountCents) || flow.amountCents <= 0) return "unresolved";
  const from = nodes.get(flow.fromNode);
  const to = nodes.get(flow.toNode);
  if (!from || !to) return "unresolved";
  if (from.locked || to.locked) return "locked";
  if (flow.phase === "checkout" && from.kind === "holding") return "checkout-sale";
  return null;
}

function columnFor(node: FundingAnalysisNode, flows: readonly FundingFlow[]): FlowColumn {
  if (SOURCE_KINDS.has(node.kind)) return "source";
  if (node.kind === "purchase") return "checkout";
  if (node.kind === "statement" || node.kind === "bill") return "later";
  const touching = flows.filter((flow) => flow.fromNode === node.id || flow.toNode === node.id);
  if (touching.length > 0 && touching.every((flow) => flow.phase === "checkout")) return "checkout";
  return "later";
}

function placeNodes(
  nodes: readonly FundingAnalysisNode[],
  flows: readonly FundingFlow[],
): PlacedNode[] {
  const ranked = nodes.map((node, index) => ({ node, index, column: columnFor(node, flows) }));
  ranked.sort((left, right) => {
    const rank = kindRank(left.node.kind) - kindRank(right.node.kind);
    if (rank !== 0) return rank;
    return left.index - right.index;
  });
  const counts = new Map<FlowColumn, number>();
  return ranked.map(({ node, column }) => {
    const index = counts.get(column) ?? 0;
    counts.set(column, index + 1);
    const paired = column === "source" && index >= DIAGRAM.sourceLaneSize;
    const row = paired ? index - DIAGRAM.sourceLaneSize : index;
    const x = paired ? DIAGRAM.sourceLane : DIAGRAM.colX[column];
    return {
      node,
      column,
      x,
      y: DIAGRAM.top + row * DIAGRAM.gap,
    };
  });
}

function kindRank(kind: string): number {
  const index = KIND_RANK.indexOf(kind);
  return index === -1 ? KIND_RANK.length : index;
}

function diagramHeight(nodes: readonly PlacedNode[], flows: readonly FundingFlow[]): number {
  const lowest = nodes.reduce((max, node) => Math.max(max, node.y), DIAGRAM.top as number);
  const longLater = flows.filter(
    (flow) => flow.phase === "later" && crossesColumns(flow, nodes),
  ).length;
  return lowest + DIAGRAM.nodeH / 2 + DIAGRAM.gutter + Math.max(0, longLater - 1) * 14 + 28;
}

function crossesColumns(flow: FundingFlow, nodes: readonly PlacedNode[]): boolean {
  const from = nodes.find((node) => node.node.id === flow.fromNode);
  const to = nodes.find((node) => node.node.id === flow.toNode);
  if (!from || !to) return false;
  return from.column !== to.column;
}

function placeFlows(
  flows: readonly FundingFlow[],
  nodes: readonly PlacedNode[],
  height: number,
  maxAmount: number,
): PlacedFlow[] {
  const byId = new Map(nodes.map((node) => [node.node.id, node]));
  const seen = new Map<string, number>();
  let gutterOrdinal = 0;
  const placed: PlacedFlow[] = [];
  for (const flow of flows) {
    const from = byId.get(flow.fromNode);
    const to = byId.get(flow.toNode);
    if (!from || !to) continue;
    const base = flowKey(flow);
    const duplicate = seen.get(base) ?? 0;
    seen.set(base, duplicate + 1);
    const key = duplicate === 0 ? base : `${base}:${duplicate}`;
    const gutter = flow.phase === "later" && from.column !== to.column;
    const ordinal = gutter ? gutterOrdinal++ : 0;
    const geometry = curve(from, to, flow.phase, height, ordinal);
    placed.push({
      key,
      flow,
      d: geometry.d,
      width: flowStrokeWidth(flow.amountCents, maxAmount),
      midX: geometry.midX,
      midY: geometry.midY,
      gutter,
    });
  }
  return placed;
}

function curve(
  from: PlacedNode,
  to: PlacedNode,
  phase: FundingFlow["phase"],
  height: number,
  gutterOrdinal: number,
): { d: string; midX: number; midY: number } {
  const sameColumn = from.column === to.column;
  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;
  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;
  if (phase === "later" && !sameColumn) {
    const gutterY = height - 32 - gutterOrdinal * 14;
    x1 = from.x;
    y1 = from.y + DIAGRAM.nodeH / 2 + 8;
    x2 = to.x;
    y2 = to.y + DIAGRAM.nodeH / 2 + 8;
    c1x = x1;
    c1y = gutterY;
    c2x = x2;
    c2y = gutterY;
  } else if (sameColumn) {
    const arcX = from.x + DIAGRAM.nodeW / 2 + 36;
    x1 = from.x + DIAGRAM.nodeW / 2 + 8;
    y1 = from.y;
    x2 = to.x + DIAGRAM.nodeW / 2 + 8;
    y2 = to.y;
    c1x = arcX;
    c1y = y1;
    c2x = arcX;
    c2y = y2;
  } else {
    const direction = Math.sign(to.x - from.x) || 1;
    x1 = from.x + direction * (DIAGRAM.nodeW / 2 + 8);
    y1 = from.y - 8;
    x2 = to.x - direction * (DIAGRAM.nodeW / 2 + 8);
    y2 = to.y - 8;
    c1x = x1 + (x2 - x1) * 0.5;
    c1y = y1 - 16;
    c2x = c1x;
    c2y = y2 - 16;
  }
  const mid = cubicPoint(x1, y1, c1x, c1y, c2x, c2y, x2, y2, 0.5);
  const d = `M ${n(x1)} ${n(y1)} C ${n(c1x)} ${n(c1y)}, ${n(c2x)} ${n(c2y)}, ${n(x2)} ${n(y2)}`;
  return { d, midX: mid.x, midY: mid.y };
}

function cubicPoint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
    y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
  };
}

function n(value: number): number {
  return Math.round(value * 100) / 100;
}
