/**
 * Presenter path: Alex delay, approval, audit, Jordan stress, HELOC, safe to spend.
 * The dev server is the memory gateway and fixture providers.
 */
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("presenter walks both scenarios", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/demo?presenter=1");
  await expect(page.getByText(/Finance engine/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("provenance-chip")).toHaveText("Provenance: fixture");
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00", { timeout: 60_000 });
  await expect(page.getByTestId("presenter-step")).toContainText("Alex");
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/alex-on-time.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByTestId("funding-total")).toHaveText("$3,709.00", { timeout: 30_000 });
  await expect(page.getByText(/Oct 30/).first()).toBeVisible();
  await expect(page.getByText(/Nov 7/).first()).toBeVisible();
  await expect(page.getByText(/CREAO investigating/i).first()).toBeVisible();
  await expect(page.getByText(/not a completed agent run/i).first()).toBeVisible();
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/alex-paycheck-delay.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByRole("button", { name: "Approve plan v2" })).toBeVisible();
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/alex-approval.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  const log = page.getByTestId("audit-log");
  await expect(log).toContainText("Approved plan v2", { timeout: 30_000 });
  await expect(log).toContainText("NESSIE_NOT_CONFIGURED");
  await expect(log).not.toContainText("Sandbox posted");
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/alex-audit.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByText("$170.00").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("heloc-excluded")).toContainText(
    "Not an existing facility—requires application",
  );
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/jordan-capital-studio.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByRole("button", { name: "Clear 25% drop" })).toBeVisible({
    timeout: 30_000,
  });
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/jordan-stress.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByTestId("safe-to-spend")).toContainText("$0.00");
  await expect(page.getByTestId("presenter-step")).toContainText("HELOC");

  const video = page.video();
  if (video) await video.saveAs("/opt/cursor/artifacts/demo-presenter.webm");
});

test("demo reset returns a seeded Alex session", async ({ page, request }) => {
  test.setTimeout(90_000);
  const reset = await request.post("/api/demo/reset");
  expect(reset.ok()).toBeTruthy();
  const body = (await reset.json()) as { applied?: boolean };
  expect(body.applied).toBe(true);
  await page.goto("/demo");
  await expect(page.getByTestId("funding-total")).toHaveText("$1,519.00", { timeout: 60_000 });
});
