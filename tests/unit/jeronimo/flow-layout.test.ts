import { describe, expect, it } from "vitest";
import {
  FLOW_STROKE_MAX,
  FLOW_STROKE_MIN,
  flowAccessibleName,
  flowStrokeWidth,
  layoutCapitalFlow,
} from "@/components/jeronimo/flow/layout";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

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
