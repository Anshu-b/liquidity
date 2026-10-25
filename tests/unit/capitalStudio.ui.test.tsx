/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";
import { usd, usdWhole } from "@/components/capital-studio/money";
import { analyzeCapitalStudio } from "@/lib/demo/capitalStudio/analyze";
import { jordanPersona } from "@/lib/demo/personas";
import { saleMarkCents } from "./support";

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

function expectNoInstrumentCodes(container: HTMLElement) {
  expect(container.textContent ?? "").not.toMatch(/SCN-/);
}

function expectRecommendedTitleMatchesLegs(container: HTMLElement) {
  const title = container
    .querySelector("[role='radio'][aria-checked='true'] [data-testid='strategy-title']")
    ?.textContent?.trim();
  const labels = [
    ...container.querySelectorAll("[data-flowing='true'] [data-testid='source-label']"),
  ].map((node) => node.textContent?.trim());
  expect(labels.length).toBeGreaterThan(0);
  if (labels.length === 1) expect(title).toBe(labels[0]);
  else for (const label of labels) expect(title ?? "").toContain(label);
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
          excludeBorrowing?: boolean;
        };
        const result = analyzeCapitalStudio({
          requestId: payload.requestId,
          marketShockPct: payload.marketShockPct,
          protectedSymbols: payload.protectedSymbols,
          excludeBorrowing: payload.excludeBorrowing,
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
    expect(container.textContent).toContain("$1,873.97");
    expect(container.textContent).toContain("$1,992.99");
    expect(container.textContent).toContain("$2,112.00");
    expect(container.textContent).toContain("Ishayu");
    expect(container.textContent).not.toMatch(/optimizeFunding|forecastHash/);
    expect(container.querySelector("[data-testid='goal-amount']")?.textContent).toBe("$40,000");
    expect(container.textContent).not.toContain("$40,000.00");
    expect(container.textContent).toContain("Cash above reserves:");
    expect(container.textContent).not.toContain("Spendable cash");
    expect(container.textContent).toContain("Home equity");
    expect(container.textContent).toContain("not used");
    expect(container.textContent).toContain("Index fund, lot A (stock)");
    expect(container.textContent).toContain("Bitcoin (crypto)");
    expectNoInstrumentCodes(container);
    expectRecommendedTitleMatchesLegs(container);

    const stock = container.querySelector<HTMLButtonElement>('[data-spec="cash-and-tax-lot-sale"]');
    expect(stock).not.toBeNull();
    await act(async () => {
      stock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const sources = [...container.querySelectorAll<HTMLElement>("[data-testid='source-node']")];
    const flowing = sources.filter((node) => node.dataset.flowing === "true");
    const ids = flowing.map((node) => node.dataset.source);
    expect(sources.map((node) => node.dataset.source)).toEqual(
      expect.arrayContaining([
        "jordan-checking",
        "jordan-savings",
        "jordan-lot-a",
        "jordan-lot-b",
        "jordan-lot-btc",
        "jordan-lot-eth",
        "jordan-sbloc",
        "jordan-home",
      ]),
    );
    expect(ids).toContain("jordan-lot-b");
    expect(ids).not.toContain("jordan-lot-btc");
    expect(sources.find((node) => node.dataset.source === "jordan-lot-btc")?.textContent).toMatch(
      /not used/,
    );
    const lot = sources.find((node) => node.dataset.source === "jordan-lot-b");
    expect(lot?.textContent).toContain("$40,000");
    expect(lot?.textContent).not.toContain("$40,000.00");
    expect(lot?.textContent).toContain("Tech stock, lot B (stock)");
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
    const source = container.querySelector<HTMLButtonElement>(
      "[data-testid='source-node'][data-flowing='true']",
    );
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
    const recommended = container.querySelector<HTMLButtonElement>('[data-spec="existing-line"]');
    expect(recommended?.getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("Securities line");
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
    expect(banner).toContain("Borrowing room $60,000 before, $54,375 after.");
    expect(banner).not.toContain("Reranked");
    expect(banner).not.toContain("→");
    const stressedStudio = analyzeCapitalStudio({ marketShockPct: -25 });
    expect(stressedStudio.ok).toBe(true);
    if (!stressedStudio.ok) return;
    const engineWinner = stressedStudio.studio.strategies.find((strategy) => strategy.recommended);
    const recommended = container.querySelector("[role='radio'][aria-checked='true']");
    expect(recommended?.getAttribute("data-spec")).toBe(engineWinner?.specId);
    expect(recommended?.textContent).not.toMatch(/\bCash\b/);
    const narrative =
      container.querySelector("[data-testid='studio-narrative']")?.textContent ?? "";
    const sold = engineWinner?.sources.find(
      (source) => source.kind === "security" || source.kind === "crypto",
    );
    expect(narrative).toContain(sold?.label ?? "");
    expect(narrative).toContain(usd(engineWinner?.costCents ?? 0));
    expect(narrative).toContain(`Protect ${sold?.label}`);
    expect(narrative).not.toMatch(/after Borrowing/);
    const blend = stressedStudio.studio.strategies.find(
      (strategy) => strategy.specId === "hybrid-cash-sale-line",
    );
    const blendCard = container.querySelector(`[data-spec="${blend?.specId}"]`);
    expect(blendCard?.textContent).toContain(blend?.explanation ?? "");
    const sale = container.querySelector("[data-spec='cash-and-tax-lot-sale']");
    expect(sale?.textContent).toMatch(/capital-gains tax/i);
    expectNoInstrumentCodes(container);
    expectRecommendedTitleMatchesLegs(container);
    expect(recommended?.textContent).not.toContain("Same mix");
    expect(
      container.querySelector("[data-testid='funding-diagram']")?.getAttribute("data-funded"),
    ).toBe("true");
    expect(container.textContent).not.toContain("Cash on hand only");
    const brokerage = jordanPersona.accounts.find((account) => account.kind === "brokerage");
    const cryptoAccount = jordanPersona.accounts.find((account) => account.kind === "crypto");
    const stockChip = container.querySelector(`[data-snapshot="${brokerage?.id}"]`);
    const cryptoChip = container.querySelector(`[data-snapshot="${cryptoAccount?.id}"]`);
    const stockText = stockChip?.textContent?.replace(/\s+/g, " ") ?? "";
    const cryptoText = cryptoChip?.textContent?.replace(/\s+/g, " ") ?? "";
    expect(stockText).toContain(
      `Stocks ${usdWhole(saleMarkCents(jordanPersona, "sell_security", true))} · was ${usdWhole(saleMarkCents(jordanPersona, "sell_security", false))}`,
    );
    expect(cryptoText).toContain(
      `Crypto ${usdWhole(saleMarkCents(jordanPersona, "sell_crypto", true))} · was ${usdWhole(saleMarkCents(jordanPersona, "sell_crypto", false))}`,
    );
    expect(stockText).not.toMatch(/\$[\d,]+\.\d{2}/);
    expect(cryptoText).not.toMatch(/\$[\d,]+\.\d{2}/);
    expect(stockText).not.toContain("two purchases");
    expect(cryptoText).not.toContain("sample prices");
    const stressedLine = stressedStudio.studio.snapshot.find(
      (row) => row.label === "Securities line",
    );
    expect(stressedLine?.amountCents).toBe(stressedStudio.studio.stress.capacityAfterCents);
    const lineText =
      container
        .querySelector(`[data-snapshot="${stressedLine?.id}"]`)
        ?.textContent?.replace(/\s+/g, " ") ?? "";
    expect(lineText).toContain(
      `Securities line ${usdWhole(stressedLine?.amountCents ?? 0)} available`,
    );
    expect(lineText).toContain("$54,375 available");

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>("[data-testid='stress-toggle']")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    const restoredStocks =
      container
        .querySelector(`[data-snapshot="${brokerage?.id}"]`)
        ?.textContent?.replace(/\s+/g, " ") ?? "";
    const restoredCrypto =
      container
        .querySelector(`[data-snapshot="${cryptoAccount?.id}"]`)
        ?.textContent?.replace(/\s+/g, " ") ?? "";
    expect(container.querySelector("[data-testid='stress-toggle']")?.textContent).toContain(
      "Simulate 25% market drop",
    );
    expect(restoredStocks).toContain(
      `Stocks ${usdWhole(saleMarkCents(jordanPersona, "sell_security", false))} · two purchases`,
    );
    expect(restoredCrypto).toContain(
      `Crypto ${usdWhole(saleMarkCents(jordanPersona, "sell_crypto", false))} · sample prices`,
    );
    expect(restoredStocks).not.toContain("was $");
    expect(restoredCrypto).not.toContain("was $");
    const calmStudio = analyzeCapitalStudio({});
    expect(calmStudio.ok).toBe(true);
    if (!calmStudio.ok) return;
    const calmLine = calmStudio.studio.snapshot.find((row) => row.label === "Securities line");
    const restoredLine =
      container
        .querySelector(`[data-snapshot="${calmLine?.id}"]`)
        ?.textContent?.replace(/\s+/g, " ") ?? "";
    expect(calmLine?.amountCents).toBe(
      jordanPersona.accounts.find((account) => account.kind === "line_of_credit")
        ?.availableCreditCents,
    );
    expect(restoredLine).toContain(
      `Securities line ${usdWhole(calmLine?.amountCents ?? 0)} available`,
    );
    expect(restoredLine).not.toContain("$54,375");
    expect(container.textContent).toContain("$1,873.97");
  });

  it("locks SCN-B without moving the line, and the sale card switches lots", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const lock = container.querySelector<HTMLButtonElement>("[data-symbol='SCN-B']");
    expect(lock?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => {
      lock?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect(container.querySelector("[data-symbol='SCN-B']")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    const message = container.querySelector("[data-testid='protect-message']")?.textContent ?? "";
    expect(message).toMatch(/not in the recommended mix/i);
    expect(message).toMatch(/unchanged/i);
    const recommended = container.querySelector("[role='radio'][aria-checked='true']");
    expect(recommended?.getAttribute("data-spec")).toBe("existing-line");
    expect(recommended?.textContent).toContain("$1,873.97");
    const sale = container.querySelector("[data-spec='cash-and-tax-lot-sale']");
    expect(sale?.textContent).toContain("$4,840.00");
    const flowing = [
      ...container.querySelectorAll<HTMLElement>(
        "[data-testid='source-node'][data-flowing='true']",
      ),
    ];
    expect(flowing.map((node) => node.dataset.source)).toContain("jordan-sbloc");
    expect(flowing.map((node) => node.dataset.source)).not.toContain("jordan-lot-b");
    expect(container.querySelector("[data-source='jordan-lot-b']")?.textContent).toMatch(
      /protected/,
    );
  });

  it("says SCN-A was not in the mix and leaves the picture unchanged", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-spec="cash-and-tax-lot-sale"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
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
    expect(
      container.querySelector("[role='radio'][aria-checked='true']")?.getAttribute("data-spec"),
    ).toBe("cash-and-tax-lot-sale");
    const flowing = [
      ...container.querySelectorAll<HTMLElement>(
        "[data-testid='source-node'][data-flowing='true']",
      ),
    ];
    expect(flowing.map((node) => node.dataset.source)).toContain("jordan-lot-b");
    expect(container.querySelector("[data-spec='existing-line']")?.textContent).toContain(
      "$1,873.97",
    );
  });

  it("labels each option cost and does not call a drawn line undrawn", async () => {
    await act(async () => {
      root.render(<CapitalStudio />);
    });
    await flush();
    const result = analyzeCapitalStudio({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const recommended = result.studio.strategies.find((strategy) => strategy.recommended);
    expect(
      recommended?.sources.some((source) => source.kind === "credit" && source.amountCents > 0),
    ).toBe(true);
    const checked = container.querySelector("[role='radio'][aria-checked='true']");
    expect(checked?.getAttribute("data-spec")).toBe(recommended?.specId);
    expect(checked?.textContent).toMatch(/Estimated cost/);

    const featured = result.studio.strategies.filter((strategy) =>
      result.studio.featuredSpecIds.includes(strategy.specId),
    );
    expect(featured.length).toBeGreaterThan(0);
    for (const strategy of featured) {
      const cost = container.querySelector(
        `[data-spec="${strategy.specId}"] [data-testid="strategy-cost"]`,
      );
      expect(cost?.textContent).toContain("Estimated cost");
      expect(strategy.costCents).not.toBeNull();
      if (strategy.costCents !== null) expect(cost?.textContent).toContain(usd(strategy.costCents));
      expect(cost?.textContent).not.toMatch(/\d{5,}/);
    }

    const line = result.studio.snapshot.find((row) => row.label === "Securities line");
    expect(line?.amountCents).not.toBeNull();
    const chip = container.querySelector(`[data-snapshot="${line?.id}"]`);
    const chipText = chip?.textContent?.replace(/\s+/g, " ") ?? "";
    expect(chipText).toContain(`${usdWhole(line?.amountCents ?? 0)} available`);
    expect(chipText).toContain(line?.note ?? "");
    expect(chipText.toLowerCase()).not.toContain("not drawn");
    expect(container.textContent?.toLowerCase()).not.toContain("not drawn");
  });
});
