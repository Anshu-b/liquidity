/**
 * Site pairing code, then the extension complete and purchase-impact calls.
 * The dev server allowlists the unpacked extension origin. No Chrome binary is launched.
 */
import { expect, test } from "@playwright/test";
import { DEV_EXTENSION_ID } from "../../extension/src/config";

const EXTENSION_ORIGIN = `chrome-extension://${DEV_EXTENSION_ID}`;

const purchase = {
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 42800,
  currency: "USD",
  amountKind: "item_price",
  taxAndShippingIncluded: "unknown",
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-25",
};

test("developer details mints a code the extension can exchange", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/demo");
  await page.getByTestId("developer-details").click();
  await page.getByTestId("connect-extension").click();
  const code = (await page.getByTestId("extension-pair-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  await expect(page.getByLabel("Chrome extension pairing code")).not.toContainText("token");

  const completed = await page.request.post("/api/extension/pair/complete", {
    data: { code },
    headers: { origin: EXTENSION_ORIGIN },
  });
  expect(completed.ok()).toBeTruthy();
  const paired = (await completed.json()) as {
    token?: string;
    personaId?: string;
    scope?: string;
  };
  expect(paired.token).toMatch(/^[a-f0-9]{64}$/);
  expect(paired.personaId).toBe("alex");
  expect(paired.scope).toBe("purchase_impact");
  expect(completed.headers()["access-control-allow-origin"]).toBe(EXTENSION_ORIGIN);

  const impact = await page.request.post("/api/purchase-impact", {
    data: { purchase, paymentMethod: "credit_card" },
    headers: {
      authorization: `Bearer ${paired.token}`,
      origin: EXTENSION_ORIGIN,
    },
  });
  expect(impact.ok()).toBeTruthy();
  const preview = (await impact.json()) as { affordability?: string };
  expect(preview.affordability).toBeTruthy();
  expect(impact.headers()["access-control-allow-origin"]).toBe(EXTENSION_ORIGIN);
});
