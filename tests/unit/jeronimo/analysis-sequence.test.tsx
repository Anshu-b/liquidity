/**
 * @vitest-environment jsdom
 */
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnalysisSequence } from "@/components/jeronimo/analysis/AnalysisSequence";
import { formatCents } from "@/components/jeronimo/motion/format";
import { candidateTitle } from "@/components/jeronimo/state/plainCopy";
import { RECOMMENDATION_LAYOUT_ID } from "@/components/jeronimo/motion/tokens";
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

async function renderSequence(props: ComponentProps<typeof AnalysisSequence>) {
  await act(async () => {
    root.render(createElement(AnalysisSequence, props));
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
});

describe("AnalysisSequence", () => {
  it("strikes the protected NVIDIA sale and holds the card plan as needing approval", async () => {
    await renderSequence({ analysis: cardThenSellFixture });
    const rows = [...container.querySelectorAll("[data-candidate-id]")];
    expect(rows.map((row) => row.getAttribute("data-candidate-id"))).toEqual([
      "sell-nvda",
      "card-later",
    ]);
    expect(rows[0]?.getAttribute("data-rejected")).toBe("true");
    expect(rows[0]?.getAttribute("data-emphasis")).toBe("none");
    expect(rows[0]?.textContent).toContain(
      "You chose to never sell NVIDIA, so this plan leaves it alone.",
    );
    expect(rows[0]?.textContent).not.toContain("US_EQUITY:");
    expect(rows[0]?.querySelector("h3")?.className).toContain("line-through");

    expect(rows[1]?.getAttribute("data-emphasis")).toBe("needs-approval");
    expect(rows[1]?.getAttribute("data-layout-id")).toBe(RECOMMENDATION_LAYOUT_ID);
    expect(rows[1]?.textContent).toContain("Needs approval");
    expect(rows[1]?.textContent).toContain(formatCents(5_915));
    expect(rows.map((row) => row.querySelector("h3")?.textContent)).toEqual(
      rows.map((row) => {
        const id = row.getAttribute("data-candidate-id");
        const candidate = cardThenSellFixture.candidates.find((item) => item.id === id);
        return candidate ? candidateTitle(candidate) : "";
      }),
    );
    expect(container.textContent).not.toContain("funded");
    expect(container.textContent).not.toContain("Recommended");
  });

  it("does not turn an empty plan lane into a recommended row", async () => {
    await renderSequence({ analysis: debitFixture });
    const row = container.querySelector("[data-candidate-id='debit-now']");
    expect(row?.getAttribute("data-emphasis")).toBe("none");
    expect(row?.getAttribute("data-layout-id")).toBeNull();
    expect(row?.textContent).toContain("No complete plan");
    expect(row?.textContent).not.toContain("Not computed");
    expect(row?.textContent).toContain(
      "Savings cannot settle before Oct 26. The earliest settlement is Oct 27, which is after the payment needs the cash.",
    );
    expect(container.textContent).not.toContain("funded");
    expect(container.textContent).not.toContain("Recommended");
    expect(container.textContent).not.toContain("Needs approval");
  });
});
