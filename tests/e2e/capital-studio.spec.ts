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

test("locking a holding reruns the optimizer only when that holding is in the mix", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=jordan");
  await expect(page.getByText("$170.00").first()).toBeVisible({ timeout: 30_000 });

  const scnb = page.locator("[data-symbol='SCN-B']");
  await scnb.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("protect-message")).toContainText("$910.71");
  await expect(page.locator("[data-symbol='SCN-B']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-A" })).toBeVisible();
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-B" })).toHaveCount(0);
  await expect(page.getByTestId("locked-out")).toContainText("Stock SCN-B is locked");

  await page.getByTestId("reset-studio").click();
  await expect(page.getByText("$170.00").first()).toBeVisible();
  await page.getByRole("radio", { name: /Cash and a stock lot/ }).click();
  await page.locator("[data-symbol='SCN-A']").click();
  await expect(page.getByTestId("protect-message")).toContainText("not in the recommended mix");
  await expect(page.getByTestId("protect-message")).toContainText("picture stays the same");
  await expect(page.getByTestId("funding-diagram")).toContainText("$35,000.00");
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-B" })).toBeVisible();
  await expect(page.getByTestId("locked-out")).toHaveCount(0);
  await expect(
    page.getByRole("radio", { name: /Cash, crypto, and a small stock sale/ }),
  ).toContainText("$170.00");
});

test("one click applies the 25% drop and shows the reranked mix", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=jordan");
  await expect(page.getByText("$170.00").first()).toBeVisible({ timeout: 30_000 });

  const toggle = page.getByTestId("stress-toggle");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveText("Clear 25% drop");
  await expect(page.getByTestId("stress-banner")).toContainText("Reranked to the $0.00 mix");
  await expect(page.getByTestId("stress-banner")).toContainText(
    "Borrowing room $60,000.00 → $54,375.00",
  );
  await expect(page.getByRole("radio", { name: /Cash and a stock lot/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Cash and a stock lot/ })).toContainText("$0.00");
  await expect(page.getByTestId("funding-diagram")).toHaveAttribute("data-funded", "true");
  await expect(page.getByTestId("funding-diagram")).toContainText("$35,000.00");
});
