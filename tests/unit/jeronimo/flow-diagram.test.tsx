/**
 * @vitest-environment jsdom
 */
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runJeronimoShellAnalysis } from "@/app/api/_lib/analyzeFunding";
import { CapitalFlowDiagram } from "@/components/jeronimo/flow/CapitalFlowDiagram";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

let container: HTMLDivElement;
let root: Root;

function mockReduced(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

async function renderDiagram(props: ComponentProps<typeof CapitalFlowDiagram>) {
  await act(async () => {
    root.render(createElement(CapitalFlowDiagram, props));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  mockReduced(true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
});

describe("CapitalFlowDiagram", () => {
  it("separates the card checkout from the later DROP and ORCH sales", async () => {
    await renderDiagram({ analysis: cardThenSellFixture });
    const section = container.querySelector("[data-testid='capital-flow']");
    expect(section?.getAttribute("data-tone")).toBe("needs_approval");
    expect(section?.getAttribute("data-emphasis")).toBe("needs-approval");
    expect(container.textContent).toContain("needs approval");
    expect(container.textContent).not.toContain("funded");

    const nvda = container.querySelector("button[data-node-id='jeronimo-nvda']");
    expect(nvda?.getAttribute("data-locked")).toBe("true");
    expect(nvda?.textContent).toContain("Excluded");
    expect(nvda?.querySelector("svg")).not.toBeNull();

    const checkout = [...container.querySelectorAll("button[data-phase='checkout']")];
    const later = [...container.querySelectorAll("button[data-phase='later']")];
    expect(checkout).toHaveLength(1);
    expect(checkout[0]?.getAttribute("aria-label")).toContain("Credit card");
    expect(later.length).toBeGreaterThan(0);
    expect(
      later.every((button) => button.getAttribute("aria-label")?.includes("not at checkout")),
    ).toBe(true);
    expect(later.every((button) => button.textContent?.includes("Later"))).toBe(true);
    expect(later.some((button) => button.getAttribute("aria-label")?.includes("DROP"))).toBe(true);
    expect(
      container.querySelector("[data-chip-only][data-flow-key='flow-orch-1215']")?.textContent,
    ).toContain("ORCH");
    expect(container.querySelector("button[data-phase='checkout'][aria-label*='DROP']")).toBeNull();

    const drawnPaths = [...container.querySelectorAll("g[data-from] path")].filter(
      (path) => (path.getAttribute("d") ?? "").trim().length > 0,
    );
    expect(drawnPaths.length).toBeGreaterThan(0);
    const bjsNodes = [...container.querySelectorAll("[data-node-id]")].filter((node) =>
      (node.textContent ?? "").includes("BJ's"),
    );
    expect(bjsNodes).toHaveLength(1);
    expect(bjsNodes[0]?.getAttribute("data-column")).toBe("checkout");
    expect(container.textContent).toContain("Card statement");
    expect(container.textContent).toContain("NVIDIA (stock)");
    expect(container.textContent).toContain("PEAK (stock)");
    expect(container.querySelector("[data-node-id='jeronimo-peak']")?.textContent).toContain(
      "$6,500",
    );
    expect(container.querySelector("[data-node-id='jeronimo-peak']")?.textContent).toContain(
      "Not used",
    );
    expect(container.textContent).not.toContain("NVDA (stock)");
    expect(container.textContent).not.toMatch(/\bNVDA\b/);
    expect(container.textContent).not.toMatch(/Wholesale/);
    expect(container.textContent).not.toMatch(/party supplies/i);
  });

  it("captions the live card with the room before dinner and the room left", async () => {
    const report = runJeronimoShellAnalysis(
      { protectNvda: true, requestId: "88888888-8888-4888-8888-888888888888" },
      "req_card",
    );
    await renderDiagram({ analysis: report.analysis });
    const card = container.querySelector("button[data-node-id='jeronimo-card']");
    expect(card?.textContent).toContain("Credit card");
    expect(card?.textContent).toContain("Limit $5,000");
    expect(card?.textContent).toContain("Owed $900");
    expect(card?.getAttribute("aria-label")).toBe(
      "Credit card, card limit $5,000, owed $900, $4,100 available before dinner, $1,700 left after dinner",
    );
    expect(container.querySelector("[data-testid='card-bridge']")?.textContent).toContain(
      "Card limit $5,000 · owed $900 · $4,100 available before dinner",
    );
    expect(container.querySelector("[data-testid='card-bridge']")?.textContent).toContain(
      "The card pays at checkout, and the statement is paid later from the sales.",
    );
    const peak = container.querySelector("button[data-node-id='jeronimo-peak']");
    expect(peak?.getAttribute("data-unused")).toBe("true");
    expect(peak?.className).not.toContain("opacity-50");
    expect(peak?.textContent).toContain("$6,500");
    expect(peak?.textContent).toContain("Not used");
    const strategy = container.querySelector("[data-testid='final-strategy']")?.textContent ?? "";
    expect(strategy).toContain("Put the $2,400 dinner on the card.");
    expect(strategy).toContain("Total cost $59.15.");
    expect(strategy).toContain("statement by Nov 18.");
    const worth = container.querySelector("[data-testid='net-worth']")?.textContent ?? "";
    expect(worth).toContain("Net worth $18,650.");
    expect(worth).toContain("Net worth $16,495.");
    expect(worth).toContain("Modeled tax $59.10 is not subtracted here.");
  });

  it("opens the inspector from a click", async () => {
    const onSelect = vi.fn();
    await renderDiagram({ analysis: cardThenSellFixture, onSelect });
    const nvda = container.querySelector("button[data-node-id='jeronimo-nvda']");
    await act(async () => {
      nvda?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onSelect).toHaveBeenCalledWith({ type: "node", id: "jeronimo-nvda" });
    expect(container.textContent).toContain("Protected. Excluded from funding.");

    const later = container.querySelector("button[data-flow-key='flow-drop-1029']");
    await act(async () => {
      later?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.textContent).toContain("This movement does not happen at checkout.");
    expect(container.textContent).toContain("Capital gains tax");
    expect(container.textContent).toContain("$59.10");
    expect(container.textContent).toContain("Forgone savings yield");

    await act(async () => {
      later?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.textContent).toContain("Select a source");
  });

  it("does not draw a debit sale at checkout or an empty plan as a success", async () => {
    await renderDiagram({ analysis: debitFixture, candidateId: "debit-now" });
    const section = container.querySelector("[data-testid='capital-flow']");
    expect(section?.getAttribute("data-tone")).toBe("infeasible");
    expect(section?.getAttribute("data-emphasis")).toBe("none");
    expect(
      container.querySelector("[data-testid='checkout-sale-excluded']")?.textContent,
    ).toContain("A sale is not drawn at checkout.");
    expect(container.querySelector("button[data-phase='checkout']")).toBeNull();
    expect(container.textContent).toContain(
      "A sale cannot settle before Oct 26. Equity settlement is T+1.",
    );
    expect(container.textContent).toContain(
      "No feasible funding strategy under these constraints.",
    );
    expect(container.textContent).not.toContain("funded");
  });
});
