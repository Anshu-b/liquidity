/**
 * Golden demo path against the fixture UI.
 * No provider is contacted. The dev server is started by playwright.config.ts.
 */
import { expect, test } from "@playwright/test";

test("delay, replan to the delayed oracle, approve, and record the audit", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00");
  await expect(page.getByText("Fictional scenario").first()).toBeVisible();

  await page.getByRole("button", { name: "Stress test" }).click();
  await page.getByRole("menuitem", { name: /Delay paycheck by 8 days/ }).click();

  await expect(page.getByTestId("funding-total")).toHaveText("$3,709.00");
  await expect(page.getByText(/CREAO investigating/i).first()).toBeVisible();
  await expect(page.getByText(/not a completed agent run/i).first()).toBeVisible();

  await page.getByRole("button", { name: "Review and approve" }).click();
  await page.getByRole("button", { name: "Approve plan v2" }).click();

  await page.getByRole("button", { name: /^Activity/ }).click();
  const log = page.getByTestId("audit-log");
  await expect(log).toContainText("Approved plan v2");
  await expect(log).toContainText("NESSIE_NOT_CONFIGURED");
  await expect(log).not.toContainText("Sandbox posted");
});
