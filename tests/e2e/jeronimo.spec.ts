/**
 * Jeronimo story against the demo page.
 * The analysis route is stubbed here. No provider is contacted.
 */
import { expect, test } from "@playwright/test";
import { INFEASIBLE_HEADLINE } from "@/components/demo/decision/planCopy";
import { feasibleAnalysis, infeasibleAnalysis } from "@/tests/support/fundingAnalysisSample";

test("problem, reset, and one fictional disclosure", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await expect(page.getByTestId("problem-headline")).toHaveText(
    "Jeronimo has $18,500 invested. So why can't he comfortably pay for a $2,400 party?",
  );
  await expect(page.getByTestId("fictional-demo")).toHaveCount(1);
  await page.getByTestId("stage-disrupt").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "disrupt");
  await page.getByTestId("reset-demo").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "problem");
  await expect(page.getByTestId("purchase-amount")).toHaveCount(0);
});

test("reduced motion paints the bars immediately", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/demo");
  const invested = page.getByTestId("bar-invested");
  await expect(invested).toBeVisible();
  const painted = await invested.evaluate((element) => {
    const view = element.getBoundingClientRect();
    return {
      width: view.width,
      animation: getComputedStyle(element).animationName,
    };
  });
  expect(painted.animation).toBe("none");
  expect(painted.width).toBeGreaterThan(80);
});

test("presentation mode advances with the right arrow", async ({ page }) => {
  await page.goto("/demo?present=1");
  const stage = page.getByTestId("jeronimo-stage");
  await expect(page.getByTestId("presentation-toggle")).toHaveAttribute("aria-pressed", "true");
  await stage.press("ArrowRight");
  await expect(stage).toHaveAttribute("data-stage", "analyze");
});

test("an infeasible analysis keeps the infeasible sentence", async ({ page }) => {
  await page.route("**/api/jeronimo/analyze", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ analysis: infeasibleAnalysis() }),
    });
  });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("decision-headline")).toHaveText(INFEASIBLE_HEADLINE);
  await expect(page.getByTestId("infeasible-copy")).toContainText(
    "Cash cannot cover the party and the reserve.",
  );
  await expect(page.getByText(/\bfunded\b/i)).toHaveCount(0);
});

test("a late response does not replace the current recommendation", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/jeronimo/analyze", async (route) => {
    const posted = route.request().postDataJSON() as { requestId: string };
    const index = calls;
    calls += 1;
    if (index === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          requestId: posted.requestId,
          analysis: infeasibleAnalysis(),
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        requestId: posted.requestId,
        analysis: feasibleAnalysis("Card, then savings"),
      }),
    });
  });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await page.getByTestId("stage-disrupt").click();
  await page.getByTestId("market-shock").selectOption("0.2");
  await expect(page.getByTestId("disrupt-status")).toContainText(
    "The engine found a feasible way to pay.",
    { timeout: 10_000 },
  );
  await page.waitForTimeout(1800);
  await expect(page.getByTestId("disrupt-status")).toContainText(
    "The engine found a feasible way to pay.",
  );
  await expect(page.getByText(INFEASIBLE_HEADLINE)).toHaveCount(0);
});
