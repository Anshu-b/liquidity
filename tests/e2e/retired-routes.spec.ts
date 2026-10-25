/**
 * Retired Alex and presenter URLs render Jeronimo.
 * Jordan's Capital Studio stays on its own routes.
 */
import { expect, test } from "@playwright/test";

const RETIRED = ["/demo?persona=alex", "/demo?presenter=1", "/demo?persona=alex&presenter=1"];

test("retired Alex and presenter query strings open Jeronimo", async ({ page }) => {
  for (const path of RETIRED) {
    await page.goto(path);
    await expect(page.getByTestId("jeronimo-stage")).toBeVisible();
    await expect(page.getByTestId("problem-headline")).toBeVisible();
    await expect(page.getByRole("link", { name: "Alex" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Presentation" })).toHaveCount(0);
    await expect(page.getByTestId("funding-total")).toHaveCount(0);
    await expect(page.getByTestId("capital-studio")).toHaveCount(0);
  }
});

test("the Ishayu switch opens Capital Studio", async ({ page }) => {
  await page.goto("/demo");
  const ishayu = page.getByTestId("demo-switcher").getByRole("link", { name: "Ishayu" });
  await expect(ishayu).toHaveAttribute("href", "/demo?studio=ishayu");
  await ishayu.click();
  await expect(page.getByTestId("capital-studio")).toBeVisible();
  await expect(page).toHaveURL(/studio=ishayu/);
});
