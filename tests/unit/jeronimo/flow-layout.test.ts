import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import {
  DIAGRAM,
  FLOW_STROKE_MAX,
  FLOW_STROKE_MIN,
  cardRoomAfterCheckout,
  flowAccessibleName,
  flowStrokeWidth,
  layoutCapitalFlow,
} from "@/components/jeronimo/flow/layout";
import { formatDisplayCents } from "@/components/jeronimo/motion/format";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

function polylinesCross(
  left: { x: number; y: number }[],
  right: { x: number; y: number }[],
): boolean {
  for (let i = 0; i < left.length - 1; i += 1) {
    for (let j = 0; j < right.length - 1; j += 1) {
      if (segmentsCross(left[i]!, left[i + 1]!, right[j]!, right[j + 1]!)) return true;
    }
  }
  return false;
}

function segmentsCross(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
): boolean {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  const abx = b1.x - a1.x;
  const aby = b1.y - a1.y;
  if (Math.abs(denom) < 1e-6) {
    if (Math.abs(abx * day - aby * dax) > 1e-4) return false;
    const overlap = (p: number, q: number, r: number, s: number) =>
      Math.min(Math.max(p, q), Math.max(r, s)) - Math.max(Math.min(p, q), Math.min(r, s));
    const horizontal = Math.abs(day) < 1e-6 && Math.abs(dby) < 1e-6;
    const vertical = Math.abs(dax) < 1e-6 && Math.abs(dbx) < 1e-6;
    if (horizontal) return overlap(a1.x, a2.x, b1.x, b2.x) > 1;
    if (vertical) return overlap(a1.y, a2.y, b1.y, b2.y) > 1;
    return overlap(a1.x, a2.x, b1.x, b2.x) > 1 && overlap(a1.y, a2.y, b1.y, b2.y) > 1;
  }
  const t = (abx * dby - aby * dbx) / denom;
  const u = (abx * day - aby * dax) / denom;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}

function segmentHitsRect(
  start: { x: number; y: number },
  end: { x: number; y: number },
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  const steps = 12;
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const x = start.x + (end.x - start.x) * t;
    const y = start.y + (end.y - start.y) * t;
    if (x > left && x < right && y > top && y < bottom) return true;
  }
  return false;
}

describe("capital flow layout", () => {
  it("scales stroke width with the published amount", () => {
    expect(flowStrokeWidth(0, 100)).toBe(FLOW_STROKE_MIN);
    expect(flowStrokeWidth(50, 100)).toBeCloseTo((FLOW_STROKE_MIN + FLOW_STROKE_MAX) / 2);
    expect(flowStrokeWidth(100, 100)).toBe(FLOW_STROKE_MAX);
  });

  it("draws the card purchase at checkout and keeps later paths off the cards", () => {
    const layout = layoutCapitalFlow(cardThenSellFixture);
    const later = layout.flows.filter((flow) => flow.flow.phase === "later");
    const checkout = layout.flows.filter((flow) => flow.flow.phase === "checkout");
    expect(layout.tone).toBe("needs_approval");
    expect(layout.chipFlows.some((flow) => flow.fromNode === "jeronimo-orch")).toBe(true);
    expect(later.some((flow) => flow.flow.fromNode === "jeronimo-orch")).toBe(false);
    for (const flow of layout.flows) {
      const text = formatDisplayCents(flow.flow.amountCents);
      const halfW = Math.max(44, text.length * 7.2) / 2;
      for (const node of layout.nodes) {
        const overlaps =
          flow.midX + halfW > node.x - 84 &&
          flow.midX - halfW < node.x + 84 &&
          flow.midY + 8 > node.y - 32 &&
          flow.midY - 8 < node.y + 32;
        expect(overlaps, `${flow.flow.id} label on ${node.node.label}`).toBe(false);
      }
    }
    expect(later.every((flow) => flow.flow.fromNode !== "jeronimo-nvda")).toBe(true);
    expect(checkout.map((flow) => flow.flow.fromNode)).toEqual(["jeronimo-card"]);
    expect(checkout.every((flow) => !flow.gutter)).toBe(true);
    expect(layout.nodes.find((node) => node.node.id === "party-purchase")?.column).toBe("checkout");
    expect(layout.nodes.find((node) => node.node.id === "party-statement")?.column).toBe("later");
    expect(layout.nodes.find((node) => node.node.id === "jeronimo-nvda")?.column).toBe("source");
    const sources = layout.nodes.filter((node) => node.column === "source");
    expect(new Set(sources.map((node) => node.x)).size).toBe(2);
    expect(Math.max(...sources.map((node) => node.y))).toBeLessThan(78 + 4 * 88);
    const boxes = layout.nodes.map((node) => ({
      left: node.x - 84,
      right: node.x + 84,
      top: node.y - 32,
      bottom: node.y + 32,
    }));
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlaps =
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("does not draw a locked holding or a sale at checkout", () => {
    const blocked = layoutCapitalFlow(cardThenSellFixture, "sell-nvda");
    expect(blocked.flows).toHaveLength(0);
    expect(blocked.excludedFlows.map((item) => item.reason)).toEqual(["locked"]);
    expect(blocked.tone).toBe("infeasible");

    const debit = layoutCapitalFlow(debitFixture, "debit-now");
    expect(debit.tone).toBe("infeasible");
    expect(debit.flows).toHaveLength(0);
    expect(debit.excludedFlows.map((item) => item.reason)).toEqual(["checkout-sale"]);
    expect(
      debit.flows.some(
        (flow) => flow.flow.phase === "checkout" && flow.flow.fromNode === "jeronimo-drop",
      ),
    ).toBe(false);
  });

  it("keeps path segments out of unrelated node interiors", () => {
    const layout = layoutCapitalFlow(cardThenSellFixture);
    for (const flow of layout.flows) {
      const points = [...flow.d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((match) => ({
        x: Number(match[1]),
        y: Number(match[2]),
      }));
      for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index]!;
        const end = points[index + 1]!;
        for (const node of layout.nodes) {
          if (node.node.id === flow.flow.fromNode || node.node.id === flow.flow.toNode) continue;
          const box = {
            left: node.x - 84 + 8,
            right: node.x + 84 - 8,
            top: node.y - 32 + 8,
            bottom: node.y + 32 - 8,
          };
          const hits = segmentHitsRect(start, end, box.left, box.top, box.right, box.bottom);
          expect(hits, `${flow.flow.id} through ${node.node.label}`).toBe(false);
          expect(start.y, `${flow.flow.id} header`).toBeGreaterThanOrEqual(48);
          expect(end.y, `${flow.flow.id} header`).toBeGreaterThanOrEqual(48);
        }
      }
    }
  });

  it("routes the live card purchase around DROP and the column titles", () => {
    for (const protectNvda of [true, false]) {
      const requestId = protectNvda
        ? "66666666-6666-4666-8666-666666666666"
        : "77777777-7777-4777-8777-777777777777";
      const report = runJeronimoShellAnalysis({ protectNvda, requestId }, "req_layout");
      const layout = layoutCapitalFlow(report.analysis);
      const checkout = layout.flows.filter((flow) => flow.flow.phase === "checkout");
      expect(checkout.length, `protect ${protectNvda}`).toBeGreaterThan(0);
      const drop = layout.nodes.find((node) => node.node.label === "DROP");
      expect(drop).toBeDefined();
      const peak = layout.nodes.find((node) => node.node.label === "PEAK");
      const card = layout.nodes.find((node) => node.node.kind === "card");
      expect(peak?.column).toBe("source");
      expect(layout.height).toBeLessThanOrEqual(DIAGRAM.top + 4 * DIAGRAM.gap + DIAGRAM.nodeH);
      expect(card).toBeDefined();
      if (peak && card) {
        expect(Math.abs(peak.y - card.y)).toBeGreaterThan(DIAGRAM.nodeH);
      }
      const room = card
        ? cardRoomAfterCheckout(
            card.node,
            report.analysis.candidates.find(
              (row) => row.id === report.analysis.recommendedCandidateId,
            )?.flows ?? [],
          )
        : null;
      expect(room).toEqual({ availableCents: 410_000, leftCents: 170_000 });
      for (const flow of layout.flows) {
        const points = [...flow.d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(
          (match) => ({
            x: Number(match[1]),
            y: Number(match[2]),
          }),
        );
        for (const point of points) {
          expect(point.y, `${flow.flow.id} header`).toBeGreaterThanOrEqual(48);
        }
        const text = formatDisplayCents(flow.flow.amountCents);
        const halfW = Math.max(44, text.length * 7.2) / 2;
        for (const node of layout.nodes) {
          const overlaps =
            flow.midX + halfW > node.x - 84 &&
            flow.midX - halfW < node.x + 84 &&
            flow.midY + 8 > node.y - 32 &&
            flow.midY - 8 < node.y + 32;
          expect(overlaps, `${flow.flow.id} label on ${node.node.label}`).toBe(false);
        }
        if (!drop || flow.flow.fromNode === drop.node.id || flow.flow.toNode === drop.node.id) {
          continue;
        }
        for (let index = 0; index < points.length - 1; index += 1) {
          const hits = segmentHitsRect(
            points[index]!,
            points[index + 1]!,
            drop.x - 84,
            drop.y - 32,
            drop.x + 84,
            drop.y + 32,
          );
          expect(hits, `${flow.flow.id} through DROP`).toBe(false);
        }
      }
      const chosen = report.analysis.candidates.find(
        (candidate) => candidate.id === report.analysis.recommendedCandidateId,
      );
      const backward = (chosen?.flows ?? []).filter((flow) => {
        const from = layout.nodes.find((node) => node.node.id === flow.fromNode);
        const to = layout.nodes.find((node) => node.node.id === flow.toNode);
        if (!from || !to) return false;
        return to.x <= from.x + 84;
      });
      for (const flow of backward) {
        expect(layout.flows.map((item) => item.flow.id)).not.toContain(flow.id);
        expect(layout.chipFlows.map((item) => item.id)).toContain(flow.id);
      }
      const drawn = layout.flows.map((flow) =>
        [...flow.d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((match) => ({
          x: Number(match[1]),
          y: Number(match[2]),
        })),
      );
      for (let i = 0; i < drawn.length; i += 1) {
        for (let j = i + 1; j < drawn.length; j += 1) {
          expect(polylinesCross(drawn[i]!, drawn[j]!), `protect ${protectNvda}`).toBe(false);
        }
      }
    }
  });

  it("names a later path so it cannot be read as checkout", () => {
    const nodes = new Map(cardThenSellFixture.nodes.map((node) => [node.id, node]));
    const later = cardThenSellFixture.candidates[0]?.flows.find(
      (flow) => flow.id === "flow-orch-1215",
    );
    const checkout = cardThenSellFixture.candidates[0]?.flows.find(
      (flow) => flow.id === "flow-card-purchase",
    );
    expect(later).toBeDefined();
    expect(checkout).toBeDefined();
    if (!later || !checkout) return;
    expect(flowAccessibleName(later, nodes)).toContain("not at checkout");
    expect(flowAccessibleName(later, nodes)).not.toContain("At checkout");
    expect(flowAccessibleName(checkout, nodes).startsWith("At checkout")).toBe(true);
  });
});
