/**
 * @vitest-environment jsdom
 */
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForecastTimeline } from "@/components/jeronimo/timeline/ForecastTimeline";
import { formatCents } from "@/components/jeronimo/motion/format";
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

async function renderTimeline(props: ComponentProps<typeof ForecastTimeline>) {
  await act(async () => {
    root.render(createElement(ForecastTimeline, props));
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

describe("ForecastTimeline", () => {
  it("scrubs the published Oct 30 balances and keeps the plan lane", async () => {
    await renderTimeline({ analysis: cardThenSellFixture });
    const section = container.querySelector("[data-testid='forecast-timeline']");
    expect(section?.getAttribute("data-plan")).toBe("present");
    expect(container.querySelector("[data-lane='with-plan']")).not.toBeNull();
    expect(container.querySelector("[data-floor='checking']")).not.toBeNull();
    expect(container.querySelector("[data-marker='paycheck']")).not.toBeNull();
    expect(container.querySelector("[data-marker='statement']")).not.toBeNull();
    expect(container.querySelector("[data-violation='2026-10-30']")).not.toBeNull();
    expect(container.textContent?.toLowerCase()).toContain("needs approval");
    expect(container.textContent).not.toContain("funded");

    const group = container.querySelector("[aria-label='Forecast days']");
    const dot = container.querySelector("[data-date='2026-10-30']");
    await act(async () => {
      dot?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    const readout = container.querySelector("[data-testid='timeline-readout']")?.textContent ?? "";
    expect(readout).toContain("Oct 30");
    expect(readout).toContain(formatCents(-45_000));
    expect(readout).toContain(formatCents(20_000));
    expect(group).not.toBeNull();
  });

  it("does not draw an empty plan lane as a success line", async () => {
    await renderTimeline({ analysis: debitFixture });
    expect(container.querySelector("[data-plan='absent']")).not.toBeNull();
    expect(container.querySelector("[data-lane='with-plan']")).toBeNull();
    expect(container.textContent).toContain(
      "No feasible funding strategy under these constraints.",
    );
    expect(container.textContent).not.toContain("funded");
    expect(container.textContent).toContain("With plan not published");

    const group = container.querySelector("[aria-label='Forecast days']");
    if (!(group instanceof HTMLElement)) throw new Error("missing forecast group");
    group.focus();
    await act(async () => {
      group.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    const readout = container.querySelector("[data-testid='timeline-readout']")?.textContent ?? "";
    expect(readout).toContain(formatCents(-195_000));
    expect(readout).toContain("With plan not published");
  });
});
