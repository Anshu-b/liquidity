/**
 * Site pairing code, then the extension complete and purchase-impact calls.
 * The dev server allowlists the unpacked extension origin. No Chrome binary is launched.
 */
import { mkdirSync } from "node:fs";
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

test("Jeronimo's popover describes the sample card workspace", async ({ page }) => {
  const paired = await pairFrom(page, "/demo", "jeronimo");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Uses a sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
  );
  expect(paired.personaId).toBe("alex");
  await shot(page, "pair-jeronimo");
});

test("Capital Studio's popover describes the sample studio workspace", async ({ page }) => {
  const paired = await pairFrom(page, "/demo?studio=jordan", "jordan");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Uses a sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.",
  );
  expect(paired.personaId).toBe("jordan");
});

test("the custom sandbox posts screen=custom and previews a purchase", async ({ page }) => {
  const paired = await pairFrom(page, "/demo?studio=custom", "custom");
  await expect(page.getByTestId("extension-pair-note")).toContainText("Uses a sample workspace");
  await expect(page.getByTestId("extension-pair-note")).toContainText(
    "checking, savings, a card, and a brokerage account",
  );
  await expect(page.getByTestId("extension-pair-note")).not.toContainText("Alex");
  await expect(page.getByTestId("extension-pair-note")).not.toContainText("Jordan");
  expect(paired.personaId).toBe("alex");
  await shot(page, "pair-custom");
});

test("Ishayu's screen posts its own screen and shows the sample studio workspace", async ({
  page,
}) => {
  const paired = await pairFrom(page, "/demo?studio=ishayu", "ishayu");
  await expect(page.getByTestId("connect-extension")).toBeVisible();
  await expect(page.getByTestId("extension-pair-note")).toContainText("line of credit");
  await expect(page.getByTestId("extension-pair-note")).not.toContainText("Alex");
  await expect(page.getByTestId("extension-pair-note")).not.toContainText("Jordan");
  expect(paired.personaId).toBe("jordan");
  await shot(page, "pair-ishayu");
});

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}.png` });
}

async function pairFrom(page: Page, path: string, screen: string): Promise<{ personaId?: string }> {
  test.setTimeout(60_000);
  await page.goto(path);
  const started = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().includes("/api/extension/pair/start"),
  );
  await page.getByRole("button", { name: "Connect Chrome extension" }).click();
  expect((await started).postDataJSON()).toEqual({ screen });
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
