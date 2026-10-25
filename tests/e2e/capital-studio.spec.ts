/**
 * Jordan's Capital Studio at laptop size. No provider is contacted.
 */
import { expect, test } from "@playwright/test";

test("strategy selection morphs the funding diagram", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=jordan");
  await expect(page.getByTestId("capital-studio")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$40,000");
  await expect(page.getByText("$170.00").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("goal-amount")).toHaveText("$40,000.00");
  await expect(page.getByText("Proposed funding").first()).toBeVisible();

  await page.getByRole("radio", { name: /Cash and a stock lot/ }).click();
  await expect(page.getByTestId("funding-diagram")).toContainText("$35,000.00");
  await expect(page.getByTestId("funding-diagram")).not.toContainText("Bitcoin");

  await page.getByTestId("source-node").first().click();
  await expect(page.getByRole("dialog")).toContainText("Proposed, not executed");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId("reset-studio").click();
  await expect(
    page.getByRole("radio", { name: /Cash, crypto, and a small stock sale/ }),
  ).toBeChecked();
  await expect(page.getByTestId("funding-diagram")).toContainText("Bitcoin");
});
