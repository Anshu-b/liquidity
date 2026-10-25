/**
 * @vitest-environment jsdom
 *
 * `/how-built` names the products on the page. It does not name Nessie.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HowBuiltPage from "@/app/how-built/page";

describe("/how-built copy", () => {
  let root: Root | undefined;

  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    class IntersectionObserverStub {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): [] {
        return [];
      }
    }
    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  });

  afterEach(() => {
    root?.unmount();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("contains no Nessie", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<HowBuiltPage />);
    });

    const text = container.textContent ?? "";
    expect(text).not.toMatch(/Nessie/i);
    expect(container.innerHTML).not.toMatch(/nessie/i);
    expect(text).toContain("Approval records a decision, and no money moves.");
    expect(text).toContain("Five products");
    expect(container.querySelectorAll("[data-sponsor]")).toHaveLength(5);
    expect(container.querySelector("[data-sponsor=nessie]")).toBeNull();
  });
});
