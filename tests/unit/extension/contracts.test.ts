/**
 * Purchase-draft edges. Unsupported currency and a tracking URL fail closed.
 */
import { describe, expect, it } from "vitest";
import { isPurchaseOrigin, purchaseDraftSchema } from "@/lib/contracts";

const base = {
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 42800,
  currency: "USD" as const,
  amountKind: "item_price" as const,
  taxAndShippingIncluded: "unknown" as const,
  extractionMethod: "manual" as const,
  confidence: "high" as const,
  intendedPurchaseOn: "2026-10-25",
};

describe("purchase draft contract", () => {
  it("rejects a path or query on siteOrigin", () => {
    expect(isPurchaseOrigin("https://www.example-merchant.test/p/tv?utm=track")).toBe(false);
    expect(isPurchaseOrigin("https://www.example-merchant.test")).toBe(true);
    const parsed = purchaseDraftSchema.safeParse({
      ...base,
      siteOrigin: "https://www.example-merchant.test/p/tv?utm=track",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a non-USD currency instead of converting it", () => {
    const parsed = purchaseDraftSchema.safeParse({ ...base, currency: "EUR" });
    expect(parsed.success).toBe(false);
  });

  it("rejects an amount above $250,000.00", () => {
    const parsed = purchaseDraftSchema.safeParse({ ...base, amountCents: 25_000_001 });
    expect(parsed.success).toBe(false);
  });

  it("rejects a long digit run in the title", () => {
    const parsed = purchaseDraftSchema.safeParse({
      ...base,
      title: "card 4242424242424242",
    });
    expect(parsed.success).toBe(false);
  });
});
