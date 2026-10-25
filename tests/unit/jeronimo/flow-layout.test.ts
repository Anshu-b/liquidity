import { describe, expect, it } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import {
  FLOW_STROKE_MAX,
  FLOW_STROKE_MIN,
  flowAccessibleName,
  flowStrokeWidth,
  layoutCapitalFlow,
} from "@/components/jeronimo/flow/layout";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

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

  it("draws DROP and ORCH later and keeps the card purchase at checkout", () => {
    const layout = layoutCapitalFlow(cardThenSellFixture);
    const later = layout.flows.filter((flow) => flow.flow.phase === "later");
    const checkout = layout.flows.filter((flow) => flow.flow.phase === "checkout");
    expect(layout.tone).toBe("needs_approval");
    expect(later.some((flow) => flow.flow.fromNode === "jeronimo-drop" && flow.gutter)).toBe(true);
    expect(later.some((flow) => flow.flow.fromNode === "jeronimo-orch")).toBe(true);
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
