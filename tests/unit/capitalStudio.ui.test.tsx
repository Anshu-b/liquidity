/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

describe("Capital Studio screen", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
        const payload = JSON.parse(String(init?.body)) as {
          requestId?: string;
          marketShockPct?: 0 | -25;
          protectedSymbols?: string[];
        };
        const result = analyzeCapitalStudio({
          requestId: payload.requestId,
          marketShockPct: payload.marketShockPct,
          protectedSymbols: payload.protectedSymbols,
        });
        if (!result.ok)
          return new Response(JSON.stringify({ error: result.error }), { status: 400 });
        return jsonResponse(result.studio);
      }),
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("selects another strategy and morphs the diagram", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    expect(container.textContent).toContain("$170.00");
    expect(container.textContent).toContain("$350.00");
    expect(container.textContent).toContain("$994.86");
    expect(container.textContent).not.toMatch(/optimizeFunding|forecastHash/);

    const stock = container.querySelector<HTMLButtonElement>('[data-spec="cash-and-tax-lot-sale"]');
    expect(stock).not.toBeNull();
    await act(async () => {
      stock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const sources = [...container.querySelectorAll<HTMLElement>("[data-testid='source-node']")];
    const ids = sources.map((node) => node.dataset.source);
    expect(ids).toContain("jordan-lot-b");
    expect(ids).not.toContain("jordan-lot-btc");
    const lot = sources.find((node) => node.dataset.source === "jordan-lot-b");
    expect(lot?.textContent).toContain("$35,000.00");
    expect(
      container.querySelector("[data-testid='funding-diagram']")?.getAttribute("data-funded"),
    ).toBe("true");
  });

  it("opens a source as a proposal and reset returns to the recommendation", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const stock = container.querySelector<HTMLButtonElement>('[data-spec="cash-and-tax-lot-sale"]');
    await act(async () => {
      stock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const source = container.querySelector<HTMLButtonElement>("[data-testid='source-node']");
    await act(async () => {
      source?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector("[role='dialog']")?.textContent).toMatch(
      /Proposed, not executed/,
    );

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[data-testid='reset-studio']")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector("[role='dialog']")).toBeNull();
    const recommended = container.querySelector<HTMLButtonElement>(
      '[data-spec="cash-crypto-and-lots"]',
    );
    expect(recommended?.getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("Bitcoin");
  });

  it("stresses the book from the control and does not fund cash alone", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const toggle = container.querySelector<HTMLButtonElement>("[data-testid='stress-toggle']");
    expect(toggle?.textContent).toContain("Simulate 25% market drop");
    await act(async () => {
      toggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect(container.querySelector("[data-testid='stress-toggle']")?.textContent).toContain(
      "Clear 25% drop",
    );
    const banner = container.querySelector("[data-testid='stress-banner']")?.textContent ?? "";
    expect(banner).toContain("Reranked to the $0.00 mix");
    expect(banner).toContain("$60,000.00");
    expect(banner).toContain("$54,375.00");
    expect(banner).toContain("→");
    const recommended = container.querySelector("[role='radio'][aria-checked='true']");
    expect(recommended?.getAttribute("data-spec")).toBe("cash-and-tax-lot-sale");
    expect(recommended?.textContent).toContain("$0.00");
    expect(
      container.querySelector("[data-testid='funding-diagram']")?.getAttribute("data-funded"),
    ).toBe("true");
    expect(container.textContent).not.toContain("Cash on hand only");
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[data-testid='reset-studio']")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect(container.querySelector("[data-testid='stress-toggle']")?.textContent).toContain(
      "Simulate 25% market drop",
    );
    expect(container.textContent).toContain("$170.00");
  });

  it("locks SCN-B, reruns the optimizer, and morphs the diagram", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const lock = container.querySelector<HTMLButtonElement>("[data-symbol='SCN-B']");
    expect(lock?.getAttribute("aria-pressed")).toBe("false");
    expect(lock?.textContent).toContain("Stock SCN-B");
    await act(async () => {
      lock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    const pressed = container.querySelector<HTMLButtonElement>("[data-symbol='SCN-B']");
    expect(pressed?.getAttribute("aria-pressed")).toBe("true");
    expect(pressed?.textContent).toContain("Locked");
    const message = container.querySelector("[data-testid='protect-message']")?.textContent ?? "";
    expect(message).toMatch(/SCN-B was in the recommended mix/i);
    expect(message).toContain("$910.71");
    const recommended = container.querySelector("[role='radio'][aria-checked='true']");
    expect(recommended?.textContent).toContain("$910.71");
    const sources = [...container.querySelectorAll<HTMLElement>("[data-testid='source-node']")];
    const ids = sources.map((node) => node.dataset.source);
    expect(ids).toContain("jordan-lot-a");
    expect(ids).not.toContain("jordan-lot-b");
    expect(container.querySelector("[data-testid='locked-out']")?.textContent).toMatch(
      /Stock SCN-B is locked/,
    );
    expect(
      container.querySelector("[data-testid='funding-diagram']")?.getAttribute("data-funded"),
    ).toBe("true");
  });

  it("says SCN-A was not in the mix and leaves the picture unchanged", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const stock = container.querySelector<HTMLButtonElement>('[data-spec="cash-and-tax-lot-sale"]');
    await act(async () => {
      stock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[data-symbol='SCN-A']")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    const message = container.querySelector("[data-testid='protect-message']")?.textContent ?? "";
    expect(message).toMatch(/not in the recommended mix/i);
    expect(message).toMatch(/unchanged/i);
    expect(message).toMatch(/picture stays the same/i);
    expect(container.querySelector("[data-testid='locked-out']")).toBeNull();
    const recommended = container.querySelector("[role='radio'][aria-checked='true']");
    expect(recommended?.getAttribute("data-spec")).toBe("cash-and-tax-lot-sale");
    const sources = [...container.querySelectorAll<HTMLElement>("[data-testid='source-node']")];
    expect(sources.map((node) => node.dataset.source)).toContain("jordan-lot-b");
    expect(sources.find((node) => node.dataset.source === "jordan-lot-b")?.textContent).toContain(
      "$35,000.00",
    );
    const winner = container.querySelector("[data-spec='cash-crypto-and-lots']");
    expect(winner?.textContent).toContain("$170.00");

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[data-testid='reset-studio']")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect(container.querySelector("[data-testid='protect-message']")).toBeNull();
    expect(container.querySelector("[data-symbol='SCN-A']")?.getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(
      container.querySelector("[data-spec='cash-crypto-and-lots']")?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("keeps the same words when reduced motion is requested", async () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: query.includes("reduce"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    expect(container.textContent).toContain("$170.00");
    expect(container.textContent).toContain("Protect this investment");
    expect(container.querySelector("[data-testid='stress-banner']")?.textContent).toMatch(
      /25% drop/,
    );
    const sizes = [...container.querySelectorAll("[data-testid='capital-studio'] *")].map((node) =>
      Number.parseFloat(getComputedStyle(node).fontSize),
    );
    expect(sizes.filter((size) => size > 0 && size < 14)).toEqual([]);
  });
});
