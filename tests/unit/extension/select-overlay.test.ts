/**
 * In-page price highlight. Clicks are stopped before they reach the store page.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { collectPriceTargets } from "../../../extension/src/extract/dom";
import { extractFromElement } from "../../../extension/src/extract/pipeline";
import { mountPriceSelectOverlay, priceTargetAt } from "../../../extension/src/page/select-overlay";

const bestBuyFixture = readFileSync(
  path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../extension/fixtures/bestbuy-like.html",
  ),
  "utf8",
);

function page(): JSDOM {
  return new JSDOM(`<!doctype html>
    <body>
      <h1>Studio headphones</h1>
      <p class="price">$199.99</p>
      <button class="buy" type="button">Add to cart</button>
      <input name="card-number" autocomplete="cc-number" value="4111111111111111" />
      <input name="address" autocomplete="street-address" value="1 Test Street" />
    </body>`);
}

describe("price select overlay", () => {
  it("lets the price receive the click by ignoring pointer events on the shield", () => {
    const { window } = page();
    const document = window.document;
    const price = document.querySelector(".price");
    expect(price).not.toBeNull();
    let pageClick = false;
    document.addEventListener("click", () => {
      pageClick = true;
    });
    mountPriceSelectOverlay(document, () => undefined);
    const host = document.getElementById("liquidity-price-select");
    const css = host?.shadowRoot?.querySelector("style")?.textContent ?? "";
    expect(css).toMatch(/\.shield\s*\{[^}]*pointer-events:\s*none/);
    expect(host?.shadowRoot?.querySelector(".shield")).not.toBeNull();
    price?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, composed: true }));
    expect(pageClick).toBe(false);
    expect(document.getElementById("liquidity-price-select")).toBeNull();
  });

  it("highlights a visible price and skips form controls", () => {
    const { window } = page();
    const targets = collectPriceTargets(window.document);
    const price = window.document.querySelector(".price");
    expect(price).not.toBeNull();
    expect(targets).toContain(price);
    expect(targets.some((element) => element.tagName === "INPUT")).toBe(false);
    expect(priceTargetAt(targets, price)).toBe(price);
    expect(priceTargetAt(targets, window.document.querySelector(".buy"))).toBeNull();
  });

  it("picks a highlighted price and does not let the click reach the page", () => {
    const { window } = page();
    const document = window.document;
    const price = document.querySelector(".price");
    expect(price).not.toBeNull();
    if (!price) return;
    let picked: Element | null = null;
    let bought = false;
    let pageClick = false;
    document.querySelector(".buy")?.addEventListener("click", () => {
      bought = true;
    });
    document.addEventListener("click", () => {
      pageClick = true;
    });
    mountPriceSelectOverlay(document, (element) => {
      picked = element;
    });
    expect(document.getElementById("liquidity-price-select")).not.toBeNull();
    price.dispatchEvent(new window.MouseEvent("click", { bubbles: true, composed: true }));
    expect(picked).toBe(price);
    expect(bought).toBe(false);
    expect(pageClick).toBe(false);
    expect(document.getElementById("liquidity-price-select")).toBeNull();
  });

  it("keeps a missed click from opening a page modal and leaves the overlay armed", () => {
    const { window } = page();
    const document = window.document;
    const buy = document.querySelector(".buy");
    expect(buy).not.toBeNull();
    if (!buy) return;
    let picked = false;
    let bought = false;
    buy.addEventListener("click", () => {
      bought = true;
    });
    mountPriceSelectOverlay(document, () => {
      picked = true;
    });
    buy.dispatchEvent(new window.MouseEvent("click", { bubbles: true, composed: true }));
    expect(picked).toBe(false);
    expect(bought).toBe(false);
    expect(document.getElementById("liquidity-price-select")).not.toBeNull();
  });

  it("removes the overlay on Escape and on Cancel", () => {
    const { window } = page();
    const document = window.document;
    let closed = 0;
    const handle = mountPriceSelectOverlay(
      document,
      () => {
        throw new Error("Esc is not a price pick");
      },
      () => {
        closed += 1;
      },
    );
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.getElementById("liquidity-price-select")).toBeNull();
    expect(closed).toBe(1);
    handle.cancel();
    expect(closed).toBe(1);

    mountPriceSelectOverlay(document, () => {
      throw new Error("Cancel is not a price pick");
    });
    const host = document.getElementById("liquidity-price-select");
    const cancel = host?.shadowRoot?.querySelector("button");
    expect(cancel).not.toBeNull();
    cancel?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, composed: true }));
    expect(document.getElementById("liquidity-price-select")).toBeNull();
  });

  it("highlights the Best Buy customer-price container and composes a click on a child span", () => {
    const { window } = new JSDOM(bestBuyFixture);
    const document = window.document;
    const targets = collectPriceTargets(document);
    const hero = document.querySelector(".priceView-hero-price");
    const child = document.querySelector(".priceView-hero-price span[aria-hidden='true'] span");
    const range = document.querySelector(".range");
    expect(hero).not.toBeNull();
    expect(child).not.toBeNull();
    expect(range).not.toBeNull();
    if (!hero || !child || !range) return;
    expect(targets).toContain(hero);
    expect(targets).not.toContain(child);
    expect(targets).not.toContain(range);
    expect(priceTargetAt(targets, child)).toBe(hero);
    expect(
      extractFromElement(
        child,
        "https://www.bestbuy.com/site/bose/123",
        new Date("2026-10-25T15:04:00.000Z"),
      ).draft?.amountCents,
    ).toBe(44_900);
    expect(targets.some((element) => (element.textContent ?? "").includes("/mo"))).toBe(false);
    mountPriceSelectOverlay(document, () => undefined);
    expect((hero as HTMLElement).style.outline).toContain("287b63");
    expect((range as HTMLElement).style.outline).toBe("");
  });
});
