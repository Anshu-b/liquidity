/**
 * Scenario lab against the live in-memory session.
 * The stored funding total stays on the seed plan. The draft total is separate.
 */
import { expect, test } from "@playwright/test";

test("normal, delayed, and repaired previews leave the stored plan alone", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/demo?persona=alex");
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00", { timeout: 60_000 });

  await page.getByTestId("scenario-lab-toggle").click();
  await expect(page.getByTestId("financial-timeline")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("timeline-lane-baseline")).toBeVisible();
  await expect(page.getByTestId("timeline-lane-disrupted")).toBeVisible();
  await expect(page.getByTestId("timeline-lane-optimized")).toBeVisible();
  await expect(page.getByTestId("scenario-funding")).toHaveText("$1,519.00");
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00");

  await page.getByTestId("payroll-delay").fill("8");
  await page.getByTestId("scenario-analyze").click();
  await expect(page.getByTestId("scenario-funding")).toHaveText("$3,709.00", { timeout: 30_000 });
  await expect(page.getByTestId("timeline-lane-optimized")).toBeVisible();
  await expect(page.getByTestId("timeline-unavailable")).toHaveCount(0);
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00");

  await page.getByTestId("scenario-reset").click();
  await expect(page.getByTestId("scenario-funding")).toHaveText("$1,519.00", { timeout: 30_000 });
  await expect(page.getByTestId("timeline-lane-optimized")).toBeVisible();
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00");
});
