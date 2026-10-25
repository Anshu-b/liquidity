/**
 * Jeronimo story against the demo page.
 * The analysis route is stubbed here. No provider is contacted.
 */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { INFEASIBLE_HEADLINE } from "@/components/demo/decision/planCopy";
import { feasibleAnalysis, infeasibleAnalysis } from "@/tests/support/fundingAnalysisSample";
import { cardThenSellFixture } from "@/tests/unit/jeronimo/fixtures";

test("homepage calls the expense a group dinner", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "The dinner" })).toBeVisible();
  await expect(page.getByText("BJ's Restaurant & Brewhouse").first()).toBeVisible();
  await expect(page.getByText(/\bparty\b/i)).toHaveCount(0);
  const figure = await page.locator("figure").innerText();
  expect(figure).toContain("$1,800");
  expect(figure).toContain("$6,000");
  expect(figure).toContain("Product illustration using fictional sample numbers");
  expect(figure).not.toMatch(/\$[\d,]+\.\d{2}/);
  expect(figure).not.toMatch(/\bAlex\b/);
  const scenarios = await page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Built for the month, and for a tuition bill." }),
    })
    .innerText();
  expect(scenarios).toContain("$18,500");
  expect(scenarios).toContain("$2,400");
  expect(scenarios).toContain("$40,000");
  expect(scenarios).not.toMatch(/\$[\d,]+\.\d{2}/);
  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/\bAlex\b/);
  expect(body).not.toMatch(/\bJordan\b/);
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: "/opt/cursor/artifacts/homepage-1440x900.png", fullPage: true });
});

test("problem, reset, and one fictional disclosure", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await expect(page.getByTestId("problem-headline")).toHaveText(
    "Jeronimo has $18,500 invested. So why can't he comfortably cover a $2,400 group dinner?",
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
  await stage.press("ArrowRight");
  await expect(stage).toHaveAttribute("data-stage", "analyze");
});

const STAGES = ["problem", "analyze", "reveal", "disrupt", "reoptimize", "explain"] as const;

test("keyboard walks every stage and reset returns to the problem", async ({ page }) => {
  await page.route("**/api/jeronimo/analyze", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ analysis: cardThenSellFixture }),
    });
  });
  await page.goto("/demo?present=1");
  const stage = page.getByTestId("jeronimo-stage");
  for (const id of STAGES.slice(1)) {
    await stage.press("ArrowRight");
    await expect(stage).toHaveAttribute("data-stage", id);
  }
  for (const id of [...STAGES].reverse().slice(1)) {
    await stage.press("ArrowLeft");
    await expect(stage).toHaveAttribute("data-stage", id);
  }
  await page.getByTestId("stage-disrupt").click();
  await expect(stage).toHaveAttribute("data-stage", "disrupt");
  await page.getByTestId("reset-demo").click();
  await expect(stage).toHaveAttribute("data-stage", "problem");
  await expect(page.getByTestId("purchase-amount")).toHaveCount(0);
  await expect(page.getByTestId("problem-headline")).toBeVisible();
});

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1512, height: 982 },
] as const;

test("mounted stages do not overlap, clip, or scroll", async ({ page }) => {
  await page.route("**/api/jeronimo/analyze", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ analysis: cardThenSellFixture }),
    });
  });

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/demo");
    await page.getByTestId("find-plan").click();
    await expect(page.getByTestId("capital-flow")).toBeVisible();
    await expect(page.getByTestId("analysis-sequence")).toBeVisible();

    for (const id of STAGES) {
      await page.getByTestId(`stage-${id}`).click();
      await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", id);
      if (id === "analyze") await expect(page.getByTestId("analysis-sequence")).toBeVisible();
      if (id === "reveal" || id === "reoptimize") {
        await expect(page.getByTestId("capital-flow")).toBeVisible();
        await expect(page.getByTestId("analysis-sequence")).toBeVisible();
      }
      if (id === "explain") await expect(page.getByTestId("explain-alternatives")).toBeVisible();
      await expect
        .poll(async () => page.evaluate(layoutIssues), {
          timeout: 2_000,
          message: `${viewport.width}x${viewport.height} ${id}`,
        })
        .toEqual({
          overlaps: [],
          clipped: [],
          scrollers: [],
        });
    }
  }
});

/**
 * Bounding boxes of visible text inside the Jeronimo shell.
 * Returns overlapping leaves, text cut by the shell, and scrolling regions.
 */
function layoutIssues() {
  const shell = document.querySelector("[data-testid=jeronimo-stage]");
  if (!(shell instanceof HTMLElement)) {
    return { overlaps: ["missing shell"], clipped: [], scrollers: [] };
  }
  const shellBox = shell.getBoundingClientRect();
  const scrollers: string[] = [];
  for (const element of shell.querySelectorAll("*")) {
    if (!(element instanceof HTMLElement)) continue;
    if (element.closest(".sr-only") || element.classList.contains("sr-only")) continue;
    const tag = element.tagName;
    if (tag === "SVG" || tag === "PATH" || tag === "INPUT") continue;
    const style = getComputedStyle(element);
    const extraY = element.scrollHeight - element.clientHeight;
    const extraX = element.scrollWidth - element.clientWidth;
    const clips =
      style.overflowY === "auto" ||
      style.overflowY === "scroll" ||
      style.overflowY === "hidden" ||
      style.overflowX === "auto" ||
      style.overflowX === "scroll" ||
      style.overflowX === "hidden";
    if (!clips) continue;
    if (extraY > 2 || extraX > 2) {
      const text = (element.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
      scrollers.push(`${tag} ${text} x${extraX} y${extraY}`);
    }
  }
  const leaves: { text: string; x: number; y: number; w: number; h: number }[] = [];
  const walker = document.createTreeWalker(shell, NodeFilter.SHOW_ELEMENT);
  let current = walker.nextNode();
  while (current) {
    const element = current as HTMLElement;
    current = walker.nextNode();
    if (!(element instanceof HTMLElement)) continue;
    if (element.closest(".sr-only")) continue;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0")
      continue;
    const text = (element.innerText ?? "").trim();
    if (!text) continue;
    const childWithText = [...element.children].some(
      (child) => child instanceof HTMLElement && (child.innerText ?? "").trim().length > 0,
    );
    if (childWithText) continue;
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    leaves.push({
      text: text.slice(0, 80),
      x: box.x,
      y: box.y,
      w: box.width,
      h: box.height,
    });
  }
  const overlaps: string[] = [];
  const clipped: string[] = [];
  for (let i = 0; i < leaves.length; i += 1) {
    const a = leaves[i]!;
    if (
      a.y < shellBox.top - 1 ||
      a.y + a.h > shellBox.bottom + 1 ||
      a.x < shellBox.left - 1 ||
      a.x + a.w > shellBox.right + 1
    ) {
      clipped.push(a.text);
    }
    for (let j = i + 1; j < leaves.length; j += 1) {
      const b = leaves[j]!;
      const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (x > 4 && y > 4) overlaps.push(`${a.text} ∩ ${b.text}`);
    }
  }
  const windowScroll =
    document.documentElement.scrollHeight - document.documentElement.clientHeight;
  if (windowScroll > 1) scrollers.push(`window ${windowScroll}`);
  return {
    overlaps: overlaps.slice(0, 8),
    clipped: clipped.slice(0, 8),
    scrollers: scrollers.slice(0, 8),
  };
}

test("reoptimize unlocks NVIDIA and shows a different cost", async ({ page }) => {
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("modeled-cost")).toContainText("$59.15");
  await expect(page.getByTestId("capital-flow")).toContainText("BJ's Restaurant & Brewhouse");
  await expect(page.getByTestId("plan-change")).toHaveCount(0);
  await expect(page.getByTestId("reveal-stage")).toContainText("Statement due");
  await expect(page.getByTestId("reveal-stage")).toContainText("Nov 18");
  await expect(page.getByTestId("reveal-stage")).not.toContainText("US_EQUITY:");
  await expect(page.getByTestId("reveal-stage")).not.toContainText("never_sell");
  await page.getByTestId("stage-reoptimize").click();
  await expect(page.getByTestId("modeled-cost")).toContainText("$0.05", { timeout: 15_000 });
  await expect(page.getByTestId("twist-transition")).toContainText("Now sold: NVIDIA");
  await expect(page.getByTestId("twist-transition")).toContainText("$59.15");
  await expect(page.getByTestId("twist-transition")).toContainText("$0.05");
  await expect(page.getByTestId("plan-change")).toContainText("$59.15");
  await expect(page.getByTestId("plan-change")).toContainText("$0.05");
  await expect(page.getByTestId("plan-change")).toContainText("NVIDIA");
  await expect(page.getByTestId("later-funding")).toContainText("Later funding totals");
  await expect(page.getByTestId("why-not")).toBeVisible();
  await expect(page.getByText("Checking then savings")).toBeHidden();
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
    "Cash cannot cover the group dinner and the reserve.",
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
