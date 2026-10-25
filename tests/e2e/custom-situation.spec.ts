/**
 * Custom sandbox at 1440×900. The engine runs in the dev server.
 * Presets only fill inputs.
 */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";

test.beforeEach(async ({ page }) => {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.addInitScript(() => window.localStorage.clear());
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("default situation renders a plan without page scroll or overlap", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await expect(page.getByRole("heading", { name: "Try your own situation" })).toBeVisible();
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("recommendation")).toContainText("cash");
  await expectFeasibleTruth(page);
  const size = await page.getByTestId("recommendation").evaluate((element) => {
    return Number.parseFloat(getComputedStyle(element).fontSize);
  });
  expect(size).toBeGreaterThanOrEqual(14);
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-default-1440x900.png` });
});

test("the $25 preset stays on cash", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-small").click();
  const recommendation = page.getByTestId("recommendation");
  await expect(recommendation).toContainText("$25", { timeout: 30_000 });
  await expect(recommendation).toHaveAttribute("data-uses-borrowing", "false");
  await expect(recommendation).toHaveAttribute("data-uses-sale", "false");
  await expect(page.getByTestId("funding-diagram")).not.toContainText(/Sell|Borrow/);
  await expect(page.getByTestId("funding-diagram")).toContainText("Checking");
  await expect(page.getByTestId("funding-diagram")).toContainText("$25");
  await expectFeasibleTruth(page);
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-25-1440x900.png` });
});

test("the $10M preset is infeasible and does not say funded", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-impossible").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The shortfall is $9,999,000",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("recommendation")).toContainText(
    "would still leave $9,999,000 unpaid",
  );
  await expect(page.getByTestId("shortfall")).toContainText(/\$[0-9,]+/);
  await expect(page.getByTestId("cost-total")).toHaveCount(0);
  await expect(page.getByTestId("custom-results")).not.toContainText(/\bfunded\b/i);
  await expect(page.getByTestId("net-worth")).toContainText("$1,000");
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-10m-1440x900.png` });
});

test("the tuition preset borrows and stays truthful", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-tuition").click();
  const recommendation = page.getByTestId("recommendation");
  await expect(recommendation).toContainText("borrowing", { timeout: 30_000 });
  await expect(recommendation).toHaveAttribute("data-uses-borrowing", "true");
  await expectFeasibleTruth(page);
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-tuition-1440x900.png` });
});

test("adding and removing a holding reruns the plan", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("holding-row")).toHaveCount(3);
  await page.getByTestId("add-holding").click();
  await expect(page.getByTestId("holding-row")).toHaveCount(4);
  await page.getByTestId("remove-holding").first().click();
  await expect(page.getByTestId("holding-row")).toHaveCount(3);
  await expect(page.getByTestId("recommendation")).toContainText(/cash|cover|cannot/i);
});

async function expectFeasibleTruth(page: import("@playwright/test").Page) {
  const diagram = page.getByTestId("funding-diagram");
  await expect(diagram).not.toContainText("No mix covers");
  const recommendation = page.getByTestId("recommendation");
  const label = await recommendation.getAttribute("data-mix-label");
  expect(label).toBeTruthy();
  const why = page.getByTestId("why-not");
  if ((await why.count()) > 0) {
    await expect(why).not.toContainText(label ?? "");
  }
}

async function expectNoOverlap(page: import("@playwright/test").Page) {
  const report = await page.evaluate(() => {
    const inputs = document.querySelector("[data-testid='custom-inputs']");
    const results = document.querySelector("[data-testid='custom-results']");
    if (!(inputs instanceof HTMLElement) || !(results instanceof HTMLElement)) {
      return { ok: false, reason: "missing columns" };
    }
    const left = inputs.getBoundingClientRect();
    const right = results.getBoundingClientRect();
    const root = document.documentElement;
    return {
      ok: left.right <= right.left + 1 && left.width > 360 && right.width > 480,
      left: left.width,
      right: right.width,
      gap: right.left - left.right,
      scroll: root.scrollHeight,
      inner: window.innerHeight,
    };
  });
  expect(report.ok, JSON.stringify(report)).toBe(true);
  expect(report.scroll).toBeLessThanOrEqual((report.inner ?? 900) + 1);
}
