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
import {
  formatDisplayCents,
  formatScenarioDate,
  movementWhen,
} from "@/components/jeronimo/motion/format";
import type { DiagramTone } from "@/components/jeronimo/motion/truth";
import { diagramTone, resolveCandidate } from "@/components/jeronimo/motion/truth";

/** SVG geometry. Width and node size are pixels in the viewBox, not cents. */
export const DIAGRAM = {
  width: 820,
  nodeW: 168,
  nodeH: 64,
  top: 72,
  /** Center spacing, in viewBox pixels. The 14px band between cards is the label row. */
  gap: 78,
  gutter: 8,
  colX: { source: 96, checkout: 496, later: 692 },
  /**
   * Second source column, in viewBox pixels.
   * A gap wide enough for a path sits between this lane and its neighbors.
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
  /**
   * Published flows kept off the drawing because they run right to left,
   * stay in one column, cross a card, or cross a path already drawn.
   * The chips still list them.
   */
  chipFlows: FundingFlow[];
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
  const pool = diagramNodes(analysis.nodes, drawable);
  const unused = unusedHoldings(pool, drawable);
  const unusedIds = new Set(unused.map((node) => node.id));
  const placedActive = placeNodes(
    pool.filter((node) => !unusedIds.has(node.id)),
    drawable,
  );
  const maxAmount = drawable.reduce((max, flow) => Math.max(max, flow.amountCents), 0);
  const placed = placeFlows(drawable, placedActive, maxAmount);
  const placedNodes = [...placedActive, ...seatUnused(unused, placedActive, placed.drawn)];
  const height = diagramHeight(placedNodes);
  return {
    width: DIAGRAM.width,
    height,
    nodes: placedNodes,
    flows: placed.drawn,
    chipFlows: placed.chipFlows,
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
  return placeFlows(drawable, layout.nodes, maxAmount).drawn;
}

/**
 * Accessible name for a path.
 *
 * @param flow - The published movement.
 * @param nodes - Nodes keyed by id.
 * @param labels - Optional spoken names keyed by node id. A missing id falls back to the node label.
 * @param asOfDate - Scenario date `YYYY-MM-DD`. A later movement on or before this date is named `On Oct 24`, not `Later`.
 * @returns A sentence that says "At checkout" or "Later, on Nov 18, not at checkout", plus the amount and the endpoints. The date is a scenario label, not an ISO string.
 * Side effects: none. Formatting throws if `amountCents` is not a safe integer.
 */
export function flowAccessibleName(
  flow: FundingFlow,
  nodes: ReadonlyMap<string, FundingAnalysisNode>,
  labels?: ReadonlyMap<string, string>,
  asOfDate?: string,
): string {
  const from = labels?.get(flow.fromNode) ?? nodes.get(flow.fromNode)?.label ?? flow.fromNode;
  const to = labels?.get(flow.toNode) ?? nodes.get(flow.toNode)?.label ?? flow.toNode;
  const amount = formatDisplayCents(flow.amountCents);
  if (flow.phase === "checkout") {
    return `At checkout, ${amount} from ${from} to ${to} on ${formatScenarioDate(flow.date)}`;
  }
  const when = movementWhen(flow.phase, flow.date, asOfDate ?? flow.date);
  if (when.startsWith("On ")) {
    return `${when}, not at checkout, ${amount} from ${from} to ${to}`;
  }
  return `Later, on ${formatScenarioDate(flow.date)}, not at checkout, ${amount} from ${from} to ${to}`;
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

/**
 * Room left on a card after the checkout charge, and the room that charge started from.
 *
 * The published card balance is the credit remaining after the purchase is applied.
 * When that remainder is smaller than the checkout charge, the charge is added back
 * so the caption can show both figures. A balance that already covers the charge is
 * left alone.
 *
 * @param node - Diagram node. Only a `card` is considered.
 * @param flows - Published flows for the candidate on screen. Amounts are integer cents.
 * @returns `availableCents` before checkout and `leftCents` after it, both integer cents.
 *   Null when this card has no positive checkout charge, or the published balance already
 *   covers that charge. It does not invent a credit limit.
 * Side effects: none.
 */
export function cardRoomAfterCheckout(
  node: FundingAnalysisNode,
  flows: readonly FundingFlow[],
): { availableCents: number; leftCents: number } | null {
  if (node.kind !== "card") return null;
  let charged = 0;
  for (const flow of flows) {
    if (flow.phase !== "checkout" || flow.fromNode !== node.id || flow.amountCents <= 0) continue;
    charged += flow.amountCents;
  }
  if (charged <= 0 || node.balanceCents >= charged) return null;
  const availableCents = node.balanceCents + charged;
  if (!Number.isSafeInteger(availableCents)) return null;
  return { availableCents, leftCents: node.balanceCents };
}

/** Nodes the diagram draws: locked nodes, every holding, and both ends of a flow that can be drawn or chipped. */
function diagramNodes(
  nodes: readonly FundingAnalysisNode[],
  flows: readonly FundingFlow[],
): FundingAnalysisNode[] {
  const used = flowEndpoints(flows);
  return nodes.filter((node) => node.locked || used.has(node.id) || node.kind === "holding");
}

/**
 * Holdings the plan neither sells nor locks.
 *
 * @param nodes - Published nodes.
 * @param flows - Drawable flows for the candidate. An endpoint counts as used.
 * @returns Those holdings, in published order. A locked holding is not included.
 * Side effects: none.
 */
export function unusedHoldings(
  nodes: readonly FundingAnalysisNode[],
  flows: readonly FundingFlow[],
): FundingAnalysisNode[] {
  const used = flowEndpoints(flows);
  return nodes.filter((node) => node.kind === "holding" && !node.locked && !used.has(node.id));
}

function flowEndpoints(flows: readonly FundingFlow[]): Set<string> {
  const used = new Set<string>();
  for (const flow of flows) {
    used.add(flow.fromNode);
    used.add(flow.toNode);
  }
  return used;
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

/**
 * Seats holdings the plan does not use in the second source lane, on a row that
 * misses the nodes and paths already drawn. A full lane continues one row lower.
 */
function seatUnused(
  unused: readonly FundingAnalysisNode[],
  placed: readonly PlacedNode[],
  drawn: readonly PlacedFlow[],
): PlacedNode[] {
  const occupied = [...placed];
  const extras: PlacedNode[] = [];
  for (const node of unused) {
    let row = 0;
    let spot: PlacedNode | null = null;
    while (row < 8) {
      const candidate: PlacedNode = {
        node,
        column: "source",
        x: DIAGRAM.sourceLane,
        y: DIAGRAM.top + row * DIAGRAM.gap,
      };
      if (
        occupied.every((other) => !boxesOverlap(candidate, other)) &&
        !boxHitsPaths(candidate, drawn)
      ) {
        spot = candidate;
        break;
      }
      row += 1;
    }
    if (!spot) {
      const lowest = occupied.reduce(
        (max, item) => Math.max(max, item.y),
        DIAGRAM.top - DIAGRAM.gap,
      );
      spot = {
        node,
        column: "source",
        x: DIAGRAM.colX.source,
        y: lowest + DIAGRAM.gap,
      };
    }
    extras.push(spot);
    occupied.push(spot);
  }
  return extras;
}

function boxesOverlap(left: PlacedNode, right: PlacedNode): boolean {
  return Math.abs(left.x - right.x) < DIAGRAM.nodeW && Math.abs(left.y - right.y) < DIAGRAM.nodeH;
}

function boxHitsPaths(node: PlacedNode, drawn: readonly PlacedFlow[]): boolean {
  const pad = 6;
  const left = node.x - DIAGRAM.nodeW / 2 - pad;
  const right = node.x + DIAGRAM.nodeW / 2 + pad;
  const top = node.y - DIAGRAM.nodeH / 2 - pad;
  const bottom = node.y + DIAGRAM.nodeH / 2 + pad;
  for (const flow of drawn) {
    const points = polyline(flow.d);
    for (let index = 0; index < points.length - 1; index += 1) {
      const start = points[index];
      const end = points[index + 1];
      if (!start || !end) continue;
      for (let step = 0; step <= 8; step += 1) {
        const t = step / 8;
        const x = start.x + (end.x - start.x) * t;
        const y = start.y + (end.y - start.y) * t;
        if (x > left && x < right && y > top && y < bottom) return true;
      }
    }
  }
  return false;
}

function kindRank(kind: string): number {
  const index = KIND_RANK.indexOf(kind);
  return index === -1 ? KIND_RANK.length : index;
}

function diagramHeight(nodes: readonly PlacedNode[]): number {
  const lowest = nodes.reduce((max, node) => Math.max(max, node.y), DIAGRAM.top as number);
  return lowest + DIAGRAM.nodeH / 2 + DIAGRAM.gutter;
}

function placeFlows(
  flows: readonly FundingFlow[],
  nodes: readonly PlacedNode[],
  maxAmount: number,
): { drawn: PlacedFlow[]; chipFlows: FundingFlow[] } {
  const byId = new Map(nodes.map((node) => [node.node.id, node]));
  const seen = new Map<string, number>();
  let gutterOrdinal = 0;
  const drawn: PlacedFlow[] = [];
  const chipFlows: FundingFlow[] = [];
  const ordered = [...flows].sort((left, right) => phaseRank(left) - phaseRank(right));
  for (const flow of ordered) {
    const from = byId.get(flow.fromNode);
    const to = byId.get(flow.toNode);
    if (!from || !to) continue;
    const base = flowKey(flow);
    const duplicate = seen.get(base) ?? 0;
    seen.set(base, duplicate + 1);
    const key = duplicate === 0 ? base : `${base}:${duplicate}`;
    const gutter = flow.phase === "later" && from.column !== to.column;
    const ordinal = gutter ? gutterOrdinal++ : 0;
    const geometry = curve(from, to, nodes, ordinal);
    const forward = to.x > from.x + DIAGRAM.nodeW * 0.5;
    const label = labelPoint(geometry.d, nodes, flow.amountCents);
    const blocked =
      !forward ||
      pathCrossesNode(geometry.d, from.node.id, to.node.id, nodes) ||
      crossesDrawn(geometry.d, drawn) ||
      labelHitsNode(label, flow.amountCents, nodes);
    if (blocked) {
      chipFlows.push(flow);
      continue;
    }
    drawn.push({
      key,
      flow,
      d: geometry.d,
      width: flowStrokeWidth(flow.amountCents, maxAmount),
      midX: label.x,
      midY: label.y,
      gutter,
    });
  }
  return { drawn, chipFlows };
}

function phaseRank(flow: FundingFlow): number {
  return flow.phase === "checkout" ? 0 : 1;
}

/** Column titles sit at y=28. A path at or above this line runs through that header. */
const HEADER_FLOOR = 48;

function pathCrossesNode(
  d: string,
  fromId: string,
  toId: string,
  nodes: readonly PlacedNode[],
): boolean {
  const points = [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
  }));
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!;
    const end = points[index + 1]!;
    for (const node of nodes) {
      if (node.node.id === fromId || node.node.id === toId) continue;
      const pad = 4;
      const left = node.x - DIAGRAM.nodeW / 2 - pad;
      const right = node.x + DIAGRAM.nodeW / 2 + pad;
      const top = node.y - DIAGRAM.nodeH / 2 - pad;
      const bottom = node.y + DIAGRAM.nodeH / 2 + pad;
      for (let step = 0; step <= 8; step += 1) {
        const t = step / 8;
        const x = start.x + (end.x - start.x) * t;
        const y = start.y + (end.y - start.y) * t;
        if (y < HEADER_FLOOR) return true;
        if (x > left && x < right && y > top && y < bottom) return true;
      }
    }
  }
  return false;
}

type Point = { x: number; y: number };

function polyline(d: string): Point[] {
  return [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
  }));
}

/** True when the new path crosses the interior of a path already accepted. Endpoint touches do not count. */
function crossesDrawn(d: string, drawn: readonly PlacedFlow[]): boolean {
  const next = polyline(d);
  for (const existing of drawn) {
    const prior = polyline(existing.d);
    for (let i = 0; i < next.length - 1; i += 1) {
      for (let j = 0; j < prior.length - 1; j += 1) {
        if (segmentsCross(next[i]!, next[i + 1]!, prior[j]!, prior[j + 1]!)) return true;
      }
    }
  }
  return false;
}

function segmentsCross(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  const abx = b1.x - a1.x;
  const aby = b1.y - a1.y;
  if (Math.abs(denom) < 1e-6) {
    if (Math.abs(abx * day - aby * dax) > 1e-4) return false;
    const horizontal = Math.abs(day) < 1e-6 && Math.abs(dby) < 1e-6;
    const vertical = Math.abs(dax) < 1e-6 && Math.abs(dbx) < 1e-6;
    if (horizontal) return overlapSpan(a1.x, a2.x, b1.x, b2.x);
    if (vertical) return overlapSpan(a1.y, a2.y, b1.y, b2.y);
    return overlapSpan(a1.x, a2.x, b1.x, b2.x) && overlapSpan(a1.y, a2.y, b1.y, b2.y);
  }
  const t = (abx * dby - aby * dbx) / denom;
  const u = (abx * day - aby * dax) / denom;
  const eps = 0.02;
  return t > eps && t < 1 - eps && u > eps && u < 1 - eps;
}

function overlapSpan(a1: number, a2: number, b1: number, b2: number): boolean {
  const overlap =
    Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));
  return overlap > 1;
}

/** Perpendicular offset, in viewBox pixels, tried on each side of the longest segment. */
const LABEL_OFFSET = 16;

/**
 * Amount anchor. The longest segment wins. The label sits 16px off that segment
 * toward the side with more room, and stays on the segment when both offsets hit a card.
 */
function labelPoint(d: string, nodes: readonly PlacedNode[], amountCents: number): Point {
  const points = polyline(d);
  let best = points[0] ?? { x: 0, y: 0 };
  let bestLength = -1;
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!;
    const end = points[index + 1]!;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length <= bestLength) continue;
    bestLength = length;
    const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const len = length || 1;
    const px = -(end.y - start.y) / len;
    const py = (end.x - start.x) / len;
    const candidates = [
      mid,
      { x: mid.x + px * LABEL_OFFSET, y: mid.y + py * LABEL_OFFSET },
      { x: mid.x - px * LABEL_OFFSET, y: mid.y - py * LABEL_OFFSET },
    ];
    best = candidates
      .map((point) => ({
        point,
        clearance: labelClearance(point, amountCents, nodes),
      }))
      .sort((left, right) => right.clearance - left.clearance)[0]!.point;
  }
  return { x: n(best.x), y: n(best.y) };
}

function labelBox(amountCents: number): { halfW: number; halfH: number } {
  const text = formatDisplayCents(amountCents);
  return { halfW: Math.max(44, text.length * 7.2) / 2, halfH: 8 };
}

/** True when the amount label's box intersects any card, including the path's own ends. */
function labelHitsNode(point: Point, amountCents: number, nodes: readonly PlacedNode[]): boolean {
  return labelClearance(point, amountCents, nodes) < 2;
}

function labelClearance(point: Point, amountCents: number, nodes: readonly PlacedNode[]): number {
  if (point.y < HEADER_FLOOR) return -1000;
  const box = labelBox(amountCents);
  let nearest = 1000;
  for (const node of nodes) {
    const left = node.x - DIAGRAM.nodeW / 2;
    const right = node.x + DIAGRAM.nodeW / 2;
    const top = node.y - DIAGRAM.nodeH / 2;
    const bottom = node.y + DIAGRAM.nodeH / 2;
    const labelLeft = point.x - box.halfW;
    const labelRight = point.x + box.halfW;
    const labelTop = point.y - box.halfH;
    const labelBottom = point.y + box.halfH;
    const xOverlap = Math.min(labelRight, right) - Math.max(labelLeft, left);
    const yOverlap = Math.min(labelBottom, bottom) - Math.max(labelTop, top);
    if (xOverlap > 0 && yOverlap > 0) {
      nearest = Math.min(nearest, -Math.min(xOverlap, yOverlap));
      continue;
    }
    const dx = point.x < left ? left - point.x : point.x > right ? point.x - right : 0;
    const dy = point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
    const distance =
      dx === 0 && dy === 0
        ? -Math.min(point.x - left, right - point.x, point.y - top, bottom - point.y)
        : Math.hypot(dx, dy);
    nearest = Math.min(nearest, distance);
  }
  return nearest;
}

function curve(
  from: PlacedNode,
  to: PlacedNode,
  nodes: readonly PlacedNode[],
  gutterOrdinal: number,
): { d: string; midX: number; midY: number } {
  const points = routeAround(from, to, nodes, gutterOrdinal);
  const mid = points[Math.floor(points.length / 2)] ?? points[0]!;
  const [first, ...rest] = points;
  const d = `M ${n(first!.x)} ${n(first!.y)}${rest.map((point) => ` L ${n(point.x)} ${n(point.y)}`).join("")}`;
  return { d, midX: mid.x, midY: mid.y };
}

const COLUMN_X = [
  DIAGRAM.colX.source,
  DIAGRAM.sourceLane,
  DIAGRAM.colX.checkout,
  DIAGRAM.colX.later,
] as const;

/**
 * Forward route that stays at the source's height until it is under the destination,
 * then enters from below. Used when the destination sits above the source, so the
 * amount is not forced into the 14px gap between cards.
 * Returns null when that shape still runs through a card.
 */
function openApproach(
  from: PlacedNode,
  to: PlacedNode,
  nodes: readonly PlacedNode[],
): { x: number; y: number }[] | null {
  if (to.x <= from.x + DIAGRAM.nodeW * 0.5) return null;
  if (to.y > from.y - DIAGRAM.nodeH / 2) return null;
  const start = edgePoint(from, "right", 0);
  const end = { x: to.x, y: to.y + DIAGRAM.nodeH / 2 };
  const points = dedupePoints([start, { x: end.x, y: start.y }, end]);
  const [first, ...rest] = points;
  if (!first) return null;
  const d = `M ${n(first.x)} ${n(first.y)}${rest.map((point) => ` L ${n(point.x)} ${n(point.y)}`).join("")}`;
  if (pathCrossesNode(d, from.node.id, to.node.id, nodes)) return null;
  return points;
}

function routeAround(
  from: PlacedNode,
  to: PlacedNode,
  nodes: readonly PlacedNode[],
  ordinal: number,
): { x: number; y: number }[] {
  const open = openApproach(from, to, nodes);
  if (open) return open;
  const nudge = ((ordinal % 3) - 1) * 4;
  const fromIdx = nearestColumn(from.x);
  const toIdx = nearestColumn(to.x);
  const direction = Math.sign(toIdx - fromIdx) || 1;
  const start = edgePoint(from, direction > 0 ? "right" : "left", nudge);
  const end = edgePoint(to, direction > 0 ? "left" : "right", nudge);
  const points = [start];
  if (fromIdx === toIdx) {
    const channel = outsideChannel(fromIdx) + nudge / 2;
    points.push({ x: channel, y: start.y }, { x: channel, y: end.y }, end);
    return dedupePoints(points);
  }
  let index = fromIdx;
  let y = start.y;
  while (index !== toIdx) {
    const next = index + direction;
    const channel =
      channelBetween(Math.min(index, next), Math.max(index, next)) + ((ordinal % 3) - 1) * 3;
    points.push({ x: channel, y });
    const nextY = next === toIdx ? end.y : gapY(nodes, COLUMN_X[next]!, end.y) + nudge;
    points.push({ x: channel, y: nextY });
    y = nextY;
    index = next;
  }
  points.push(end);
  return dedupePoints(points);
}

function nearestColumn(x: number): number {
  let best = 0;
  let distance = Math.abs(x - COLUMN_X[0]!);
  for (let index = 1; index < COLUMN_X.length; index += 1) {
    const next = Math.abs(x - COLUMN_X[index]!);
    if (next < distance) {
      best = index;
      distance = next;
    }
  }
  return best;
}

function channelBetween(left: number, right: number): number {
  return (COLUMN_X[left]! + DIAGRAM.nodeW / 2 + COLUMN_X[right]! - DIAGRAM.nodeW / 2) / 2;
}

function outsideChannel(index: number): number {
  if (index < COLUMN_X.length - 1) return channelBetween(index, index + 1);
  return channelBetween(index - 1, index);
}

function edgePoint(
  node: PlacedNode,
  side: "left" | "right",
  yOffset: number,
): { x: number; y: number } {
  const limit = DIAGRAM.nodeH / 2 - 14;
  const y = Math.min(node.y + limit, Math.max(node.y - limit, node.y + yOffset));
  const x = side === "right" ? node.x + DIAGRAM.nodeW / 2 : node.x - DIAGRAM.nodeW / 2;
  return { x, y };
}

function gapY(nodes: readonly PlacedNode[], columnX: number, prefer: number): number {
  const rows = nodes
    .filter((node) => Math.abs(node.x - columnX) < 24)
    .sort((left, right) => left.y - right.y);
  const preferred = Math.max(HEADER_FLOOR, prefer);
  if (rows.length === 0) return preferred;
  const blocked = rows.some((node) => Math.abs(node.y - preferred) < DIAGRAM.nodeH / 2 + 8);
  if (!blocked) return preferred;
  const gaps: number[] = [];
  for (let index = 0; index < rows.length - 1; index += 1) {
    gaps.push((rows[index]!.y + rows[index + 1]!.y) / 2);
  }
  gaps.push(rows[rows.length - 1]!.y + DIAGRAM.nodeH / 2 + 16);
  const above = rows[0]!.y - DIAGRAM.nodeH / 2 - 16;
  if (above >= HEADER_FLOOR) gaps.push(above);
  const safe = gaps.filter((y) => y >= HEADER_FLOOR);
  safe.sort((left, right) => Math.abs(left - preferred) - Math.abs(right - preferred));
  return safe[0] ?? preferred;
}

function dedupePoints(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const point of points) {
    const previous = out[out.length - 1];
    if (previous && previous.x === point.x && previous.y === point.y) continue;
    out.push(point);
  }
  return out;
}

function n(value: number): number {
  return Math.round(value * 100) / 100;
}
