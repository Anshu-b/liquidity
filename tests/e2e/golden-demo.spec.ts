/**
 * Golden demo path against the fixture UI.
 * No provider is contacted. The dev server is started by playwright.config.ts.
 */
import { expect, test } from "@playwright/test";

test("delay, replan to the delayed oracle, approve, and record the audit", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/demo?persona=alex");
  await expect(page.getByText(/Finance engine/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00", { timeout: 60_000 });
  await expect(page.getByText("Fictional scenario").first()).toBeVisible();

  await page.getByRole("button", { name: "Stress test" }).click();
  await page.getByRole("menuitem", { name: /Delay paycheck by 8 days/ }).click();

  await expect(page.getByTestId("funding-total")).toHaveText("$3,709.00", { timeout: 30_000 });
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/alex-paycheck-delay.png",
    fullPage: true,
  });
  await expect(page.getByText(/CREAO investigating/i).first()).toBeVisible();
  await expect(page.getByText(/not a completed agent run/i).first()).toBeVisible();

  await page.getByRole("button", { name: "Review and approve" }).click();
  await page.getByRole("button", { name: "Approve plan v2" }).click();

  await page.getByRole("button", { name: /^Activity/ }).click();
  const log = page.getByTestId("audit-log");
  await expect(log).toContainText("Approved plan v2", { timeout: 30_000 });
  await expect(log).toContainText("NESSIE_NOT_CONFIGURED");
  await expect(log).not.toContainText("Sandbox posted");

  await page.getByRole("radio", { name: "Scenario B" }).click();
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Ishayu").first()).toBeVisible();
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/jordan-capital-studio.png",
    fullPage: true,
  });
});
