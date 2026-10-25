/**
 * Extractor cases T12–T17, T27, and T30.
 * Fixtures are saved page fragments. jsdom does not execute scripts.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  extractFromElement,
  extractPurchase,
  manualDraft,
} from "../../../extension/src/extract/pipeline";
import { itemPropAmountCents } from "../../../extension/src/extract/structured";

const fixtures = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../extension/fixtures",
);
const PAGE = "https://www.example-merchant.test/p/tv?utm=track";
const NOW = new Date("2026-10-25T15:04:00.000Z");

function load(name: string): Document {
  const html = readFileSync(path.join(fixtures, name), "utf8");
  return new JSDOM(html, { url: PAGE }).window.document;
}

describe("itemprop prices", () => {
  it("reads one USD amount from sale text and rejects two different amounts", () => {
    expect(itemPropAmountCents("Now $99.00")).toBe(9_900);
    expect(itemPropAmountCents("$3.97")).toBe(397);
    expect(itemPropAmountCents("Was $129 Now $99")).toBeNull();
    expect(itemPropAmountCents("Was $129.00 Now $99.00")).toBeNull();
  });

  it("grounds Now $99.00 from itemprop and does not guess a was/now pair", () => {
    const now = new Date("2026-10-25T15:04:00.000Z");
    const page = "https://www.walmart.com/ip/airpods/1";
    const single = new JSDOM(
      `<!doctype html><body><h1>AirPods</h1><span itemprop="price">Now $99.00</span></body>`,
      { url: page },
    ).window.document;
    expect(extractPurchase(single, page, now).draft?.amountCents).toBe(9_900);
    const plain = new JSDOM(
      `<!doctype html><body><h1>Item</h1><span itemprop="price">$3.97</span></body>`,
      { url: page },
    ).window.document;
    expect(extractPurchase(plain, page, now).draft?.amountCents).toBe(397);
    const both = new JSDOM(
      `<!doctype html><body><h1>AirPods</h1><span itemprop="price">Was $129 Now $99</span></body>`,
      { url: page },
    ).window.document;
    const rejected = extractPurchase(both, page, now);
    expect(rejected.draft).toBeNull();
    expect(rejected.draft?.amountCents).not.toBe(12_900);
    expect(rejected.draft?.amountCents).not.toBe(9_900);
  });
});

describe("purchase extraction", () => {
  it("T12 grounds a JSON-LD product and drops the tracking query", () => {
    const outcome = extractPurchase(load("t12-jsonld.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      merchant: "example-merchant.test",
      siteOrigin: "https://www.example-merchant.test",
      title: "Cedar floor lamp",
      amountCents: 42800,
      currency: "USD",
      extractionMethod: "json_ld",
      confidence: "high",
      intendedPurchaseOn: "2026-10-25",
    });
    expect(JSON.stringify(outcome)).not.toContain("utm");
    expect(JSON.stringify(outcome)).not.toContain("9999");
    expect(JSON.stringify(outcome)).not.toContain("8888");
  });

  it("T13 keeps the cart subtotal and does not add line prices", () => {
    const outcome = extractPurchase(load("t13-cart.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      amountCents: 4700,
      amountKind: "subtotal",
      taxAndShippingIncluded: false,
      currency: "USD",
    });
    expect(outcome.draft?.amountCents).not.toBe(2000 + 1500);
    expect(outcome.draft?.amountCents).not.toBe(4000 + 1500 - 500);
  });

  it("T14 prefers the sale price over a crossed-out MSRP", () => {
    const outcome = extractPurchase(load("t14-sale.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      title: "Wool coat",
      amountCents: 14999,
      extractionMethod: "semantic_dom",
      currency: "USD",
    });
    expect(outcome.draft?.amountCents).not.toBe(19999);
  });

  it("T15 ignores a monthly figure when a full price is present", () => {
    const outcome = extractPurchase(load("t15-installment.html"), PAGE, NOW);
    expect(outcome.draft?.amountCents).toBe(29900);
    expect(
      outcome.candidates.some(
        (candidate) => candidate.installment && candidate.amountCents === 2500,
      ),
    ).toBe(true);
  });

  it("T15 does not treat an installment-only page as the full price", () => {
    const outcome = extractPurchase(load("t15-installment-only.html"), PAGE, NOW);
    expect(outcome.draft).toBeNull();
    expect(outcome.warnings.join(" ")).toMatch(/monthly|installment/i);
  });

  it("T16 records a subtotal when tax and shipping are still missing", () => {
    const outcome = extractPurchase(load("t16-subtotal.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      amountCents: 8200,
      amountKind: "subtotal",
      taxAndShippingIncluded: false,
    });
  });

  it("T17 does not convert a euro price into USD", () => {
    const outcome = extractPurchase(load("t17-eur.html"), PAGE, NOW);
    expect(outcome.draft).toBeNull();
    expect(outcome.unsupportedCurrencies).toContain("EUR");
    expect(outcome.warnings.join(" ")).toMatch(/USD/);
    expect(outcome.candidates.some((candidate) => candidate.currency === "USD")).toBe(false);
  });

  it("T17 refuses a page that shows both euros and dollars", () => {
    const outcome = extractPurchase(load("t17-mixed.html"), PAGE, NOW);
    expect(outcome.draft).toBeNull();
    expect(outcome.unsupportedCurrencies).toContain("EUR");
    expect(outcome.warnings.join(" ")).toMatch(/more than one currency/i);
  });

  it("T17 does not pick between two unlabeled prices", () => {
    const outcome = extractPurchase(load("t17-ambiguous.html"), PAGE, NOW);
    expect(outcome.draft).toBeNull();
    expect(outcome.warnings.join(" ")).toMatch(/more than one price/i);
  });

  it("T27 never reads card, CVV, password, or promo field values", () => {
    const document = load("t27-secrets.html");
    const outcome = extractPurchase(document, PAGE, NOW);
    const serialized = JSON.stringify(outcome);
    expect(serialized).not.toContain("pw-swordfish-test");
    expect(serialized).not.toContain("4242424242424242");
    expect(serialized).not.toContain("999");
    expect(outcome.draft).toMatchObject({ amountCents: 6400, currency: "USD" });
    expect(outcome.draft?.amountCents).not.toBe(100);
    expect(outcome.skippedSensitiveFields).toBeGreaterThanOrEqual(3);
    const promo = document.querySelector("input[name='promo']");
    expect(promo).not.toBeNull();
    if (!promo) return;
    expect(extractFromElement(promo, PAGE, NOW).draft).toBeNull();
  });

  it("T30 accepts a click or a typed amount on an unlabeled page", () => {
    const document = load("t30-unknown.html");
    const outcome = extractPurchase(document, PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      merchant: "example-merchant.test",
      siteOrigin: "https://www.example-merchant.test",
      title: "Ask for today's tag",
      amountCents: 6400,
      confidence: "needs_confirmation",
      extractionMethod: "semantic_dom",
      intendedPurchaseOn: "2026-10-25",
    });
    const tag = document.querySelector(".tag");
    expect(tag).not.toBeNull();
    if (!tag) return;
    expect(extractFromElement(tag, PAGE, NOW).draft).toMatchObject({
      amountCents: 6400,
      extractionMethod: "user_selected",
      confidence: "needs_confirmation",
      amountKind: "item_price",
    });
    const typed = manualDraft({
      merchant: "example-merchant.test",
      siteOrigin: "https://www.example-merchant.test",
      amountCents: 6400,
      intendedPurchaseOn: "2026-10-25",
      title: "Ask for today's tag",
    });
    expect(typed.ok).toBe(true);
    if (!typed.ok) return;
    expect(typed.draft).toMatchObject({
      extractionMethod: "manual",
      amountKind: "user_entered",
      confidence: "high",
      amountCents: 6400,
    });
  });

  it("prefers a Nike-like JSON-LD price over other visible amounts", () => {
    const outcome = extractPurchase(load("nike-like.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      title: "Court Low",
      amountCents: 16_500,
      currency: "USD",
      extractionMethod: "json_ld",
    });
    expect(outcome.warnings.join(" ")).not.toMatch(/more than one price/i);
  });

  it("prefers Shopify meta and product JSON over a compare-at price", () => {
    const outcome = extractPurchase(load("shopify-like.html"), PAGE, NOW);
    expect(outcome.draft).toMatchObject({
      title: "Tree Runner",
      amountCents: 10_000,
      currency: "USD",
    });
    expect(outcome.draft?.amountCents).not.toBe(12_800);
    expect(outcome.draft?.amountCents).not.toBe(7_500);
    expect(outcome.warnings.filter((warning) => warning.includes("ignored"))).toHaveLength(1);
    expect(JSON.stringify(outcome)).not.toContain("4242424242424242");
  });

  it("reads a Best Buy-like split customer price and ignores financing, ranges, and was prices", () => {
    const page = "https://www.bestbuy.com/site/bose-quietcomfort-ultra-headphones/123?skuId=1";
    const document = load("bestbuy-like.html");
    const outcome = extractPurchase(document, page, NOW);
    expect(outcome.draft).toMatchObject({
      merchant: "bestbuy.com",
      siteOrigin: "https://www.bestbuy.com",
      title: "Bose QuietComfort Ultra Headphones (2nd Gen)",
      amountCents: 44_900,
      currency: "USD",
    });
    expect(outcome.draft?.amountCents).not.toBe(4_490_000);
    expect(outcome.draft?.amountCents).not.toBe(3_742);
    expect(outcome.draft?.amountCents).not.toBe(10_999);
    expect(outcome.draft?.amountCents).not.toBe(33_399);
    expect(outcome.draft?.amountCents).not.toBe(47_999);
    expect(outcome.warnings.join(" ")).not.toMatch(/more than one price/i);
    expect(JSON.stringify(outcome)).not.toContain("1 Test Street");
    const cents = document.querySelector(".priceView-hero-price span[aria-hidden='true'] span");
    expect(cents).not.toBeNull();
    if (!cents) return;
    expect(extractFromElement(cents, page, NOW).draft).toMatchObject({
      amountCents: 44_900,
      extractionMethod: "user_selected",
    });
  });

  it("still reads the earlier Best Buy split of dollars and two-digit cents", () => {
    const html = `<div class="priceView-hero-price priceView-customer-price">
      <span aria-hidden="true">$</span>
      <span aria-hidden="true">199</span>
      <span class="priceView-hero-price-cents" aria-hidden="true">99</span>
    </div>
    <p>or $16.67/mo</p>`;
    const document = new JSDOM(html, { url: PAGE }).window.document;
    const outcome = extractPurchase(document, PAGE, NOW);
    expect(outcome.draft?.amountCents).toBe(19_999);
    expect(outcome.draft?.amountCents).not.toBe(1_999_900);
  });

  it("prefills merchant and title when a Best Buy-like price cannot be grounded", () => {
    const page = "https://www.bestbuy.com/site/bose-quietcomfort-ultra-headphones/123";
    const document = load("bestbuy-like.html");
    document.querySelector("[data-testid='customer-price']")?.remove();
    const outcome = extractPurchase(document, page, NOW);
    expect(outcome.draft).toBeNull();
    expect(outcome.merchantHint).toBe("bestbuy.com");
    expect(outcome.titleHint).toBe("Bose QuietComfort Ultra Headphones (2nd Gen) - Black");
    expect(outcome.titleHint).not.toMatch(/Best Buy/);
  });

  it("does not read element values in the extractor sources", () => {
    const dir = path.join(fixtures, "../src/extract");
    const offenders: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".ts")) continue;
      const source = readFileSync(path.join(dir, name), "utf8");
      const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      if (/\.value\b/.test(code)) offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});
