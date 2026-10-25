/**
 * Site pairing code, then the extension complete and purchase-impact calls.
 * The dev server allowlists the unpacked extension origin. No Chrome binary is launched.
 */
import { expect, test, type Page } from "@playwright/test";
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

test("Jeronimo's code pairs Alex and previews a purchase", async ({ page }) => {
  const paired = await pairFrom(page, "/demo");
  await expect(page.getByTestId("extension-pair-note")).toContainText(
    "Jeronimo has no pairing workspace",
  );
  await expect(page.getByTestId("extension-pair-note")).toContainText("Alex's fictional workspace");
  expect(paired.personaId).toBe("alex");
});

test("Capital Studio's code pairs Jordan and previews a purchase", async ({ page }) => {
  const paired = await pairFrom(page, "/demo?studio=jordan");
  await expect(page.getByTestId("extension-pair-note")).toContainText(
    "Scoped to Jordan's fictional workspace.",
  );
  expect(paired.personaId).toBe("jordan");
});

test("Ishayu's screen pairs the jordan seed and names Ishayu", async ({ page }) => {
  const paired = await pairFrom(page, "/demo?persona=ishayu");
  await expect(page.getByTestId("extension-pair-note")).toContainText(
    "Ishayu has no pairing workspace",
  );
  await expect(page.getByTestId("extension-pair-note")).toContainText(
    "Jordan's fictional workspace",
  );
  expect(paired.personaId).toBe("jordan");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$40,000");
});

async function pairFrom(page: Page, path: string): Promise<{ personaId?: string }> {
  test.setTimeout(60_000);
  await page.goto(path);
  await page.getByRole("button", { name: "Connect Chrome extension" }).click();
  const code = (await page.getByTestId("extension-pair-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  await expect(page.getByLabel("Chrome extension pairing code")).toContainText("Expires");
  await expect(page.getByLabel("Chrome extension pairing code")).not.toContainText("token");
  await page.getByRole("button", { name: "Copy code" }).click();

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
  return paired;
}
