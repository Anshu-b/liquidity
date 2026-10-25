/**
 * Explain stage against the live Jeronimo analysis route.
 * The route is the engine. This spec does not stub a balance.
 */
import { expect, test } from "@playwright/test";

const RAW = /POLICY_[A-Z0-9_]+|US_EQUITY:|US_BOND:|CRYPTO:|\bnever_sell\b|\d[\d,]*\s+cents\b/;

test("explain ranks the engine's plans without raw codes or overlap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "explain");

  const rows = page.getByTestId("explain-alternative");
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("explain-verdict")).toContainText(/\$\d/);
  await expect(page.getByTestId("explain-alternative").filter({ hasText: "Chosen" })).toHaveCount(
    1,
  );
  await expect(
    page.getByTestId("explain-alternative").filter({ hasText: "Feasible, but costlier" }),
  ).toHaveCount(1);
  await expect(page.getByTestId("explain-alternative").filter({ hasText: "Rejected" })).toHaveCount(
    1,
  );
  await expect(page.getByTestId("explain-cost-chart")).toBeVisible();
  await expect(page.getByTestId("explain-cost-y-axis")).toHaveText("Plan");
  await expect(page.getByTestId("explain-cost-x-axis")).toContainText("Modeled cost");
  await expect(page.getByTestId("explain-activity")).toBeVisible();

  const collapsed = await page.getByTestId("explain-stage").innerText();
  expect(collapsed).not.toMatch(RAW);
  expect(collapsed).toContain("NVIDIA");
  expect(collapsed).toContain("short of your safety cushion");

  const barWidths = await page
    .getByTestId("explain-cost-bar")
    .evaluateAll((bars) => bars.map((bar) => (bar as HTMLElement).getBoundingClientRect().width));
  expect(barWidths.length).toBeGreaterThanOrEqual(2);
  expect(new Set(barWidths.map((width) => Math.round(width))).size).toBe(barWidths.length);

  await expect
    .poll(async () => page.evaluate(layoutIssues), { timeout: 2_000 })
    .toEqual({ overlaps: [], clipped: [], scrollers: [] });

  const shot = process.env.EXPLAIN_SCREENSHOT;
  if (shot) await page.screenshot({ path: shot, fullPage: false });

  await page.getByTestId("explain-activity-toggle").click();
  await expect(page.getByTestId("explain-activity-detail")).toBeVisible();
  const opened = await page.getByTestId("explain-stage").innerText();
  expect(opened).not.toMatch(RAW);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("explain-activity-detail")).toHaveCount(0);

  const first = rows.first();
  await first.focus();
  await expect(first).toBeFocused();
});

test("explain bars are already drawn when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  const bar = page.getByTestId("explain-cost-bar").first();
  await expect(bar).toBeVisible();
  const painted = await bar.evaluate((element) => {
    const view = element.getBoundingClientRect();
    return {
      width: view.width,
      animation: getComputedStyle(element).animationName,
    };
  });
  expect(painted.animation).toBe("none");
  expect(painted.width).toBeGreaterThan(8);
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
