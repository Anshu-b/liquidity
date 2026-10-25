/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AnalysisSceneSlot,
  CapitalFlowSlot,
  ForecastTimelineSlot,
} from "@/components/jeronimo/shell/slots";
import { DisruptStage } from "@/components/jeronimo/stages/DisruptStage";
import { DEFAULT_TWIST } from "@/components/jeronimo/state/model";
import { cardThenSellFixture, debitFixture } from "@/tests/unit/jeronimo/fixtures";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: () => ({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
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

describe("Jeronimo shell slots", () => {
  it("stays idle until an analysis exists", async () => {
    const onSelect = vi.fn();
    await act(async () => {
      root.render(createElement(CapitalFlowSlot, { analysis: null, onSelect }));
    });
    expect(
      container.querySelector("[data-testid='capital-flow-slot']")?.getAttribute("data-ready"),
    ).toBe("false");
    expect(container.querySelector("[data-testid='capital-flow']")).toBeNull();
    expect(container.textContent).toContain("after the engine answers");
  });

  it("mounts the published diagram, candidates, and forecast", async () => {
    const onSelect = vi.fn();
    await act(async () => {
      root.render(
        createElement(
          "div",
          null,
          createElement(CapitalFlowSlot, { analysis: cardThenSellFixture, onSelect }),
          createElement(AnalysisSceneSlot, { analysis: cardThenSellFixture, onSelect }),
          createElement(ForecastTimelineSlot, { analysis: debitFixture, onSelect }),
        ),
      );
    });
    expect(container.querySelector("[data-testid='capital-flow']")).not.toBeNull();
    expect(container.querySelector("[data-emphasis='needs-approval']")).not.toBeNull();
    expect(container.querySelector("[data-testid='analysis-sequence']")).not.toBeNull();
    expect(container.querySelector("[data-plan='absent']")).not.toBeNull();
    expect(container.textContent?.toLowerCase()).not.toContain("funded");
    expect(container.textContent).toContain(
      "No feasible funding strategy under these constraints.",
    );
  });

  it("shows the published twist instead of a success pose", async () => {
    await act(async () => {
      root.render(
        createElement(DisruptStage, {
          twist: DEFAULT_TWIST,
          view: null,
          previous: cardThenSellFixture,
          next: debitFixture,
          phase: "ready",
          error: null,
          onChange: () => undefined,
        }),
      );
    });
    expect(
      container.querySelector("[data-testid='twist-transition']")?.getAttribute("data-emphasis"),
    ).toBe("none");
    expect(container.textContent).toContain(
      "No feasible funding strategy under these constraints.",
    );
    expect(container.textContent?.toLowerCase()).not.toContain("funded");
    expect(container.textContent?.toLowerCase()).not.toContain("cost fell");
  });
});
