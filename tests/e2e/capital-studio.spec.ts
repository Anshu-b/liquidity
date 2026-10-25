/**
 * Jordan's Capital Studio at laptop size. No provider is contacted.
 */
import { expect, test, type Page } from "@playwright/test";

/** The Next.js dev indicator is not part of the demo. */
async function hideDevIndicator(page: Page): Promise<void> {
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
}

test("strategy selection morphs the funding diagram", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByTestId("capital-studio")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$40,000");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("tuition");
  await expect(page.getByText("Ishayu").first()).toBeVisible();
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("goal-amount")).toHaveText("$40,000.00");
  await expect(page.getByText("Proposed funding").first()).toBeVisible();
  await expect(page.getByText("Fictional demo").first()).toBeVisible();

  await page.getByRole("radio", { name: /Cash and a stock lot/ }).click();
  await expect(page.getByTestId("funding-diagram")).toContainText("$40,000.00");
  await expect(page.getByTestId("funding-diagram")).not.toContainText("Bitcoin");

  await page.getByTestId("source-node").first().click();
  await expect(page.getByRole("dialog")).toContainText("Proposed, not executed");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId("reset-studio").click();
  await expect(page.getByRole("radio", { name: /Securities line alone/ })).toBeChecked();
  await expect(page.getByTestId("funding-diagram")).toContainText("Securities line");
});

const STUDIO_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1512, height: 982 },
] as const;

test("header text stays apart and each flow meets its card and the goal", async ({ page }) => {
  test.setTimeout(90_000);
  for (const viewport of STUDIO_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/demo?studio=jordan");
    await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Ishayu").first()).toBeVisible();
    // A single horizontal stroke has an empty layout box, so Playwright calls it
    // hidden. The span check below is the visibility proof.
    await expect(page.getByTestId("funding-path").first()).toBeAttached();
    await expect(page.getByText("Capital One Nessie")).toBeHidden();
    await expect(page.getByTestId("heloc-excluded")).toContainText(
      "Not an existing facility—requires application",
    );
    await expect(page.getByTestId("safe-to-spend")).toContainText("$0.00");

    const report = await page.evaluate(() => {
      function intersects(a: DOMRect, b: DOMRect): boolean {
        return (
          a.left < b.right - 1 &&
          a.right > b.left + 1 &&
          a.top < b.bottom - 1 &&
          a.bottom > b.top + 1
        );
      }
      const items = [...document.querySelectorAll<HTMLElement>("[data-header-item]")];
      const overlaps: string[] = [];
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const left = items[i];
          const right = items[j];
          if (!left || !right) continue;
          if (intersects(left.getBoundingClientRect(), right.getBoundingClientRect())) {
            overlaps.push(
              `${left.textContent?.slice(0, 32) ?? ""} | ${right.textContent?.slice(0, 32) ?? ""}`,
            );
          }
        }
      }
      const footer = document.querySelector("body > footer");
      const header = document.querySelector("[data-testid='studio-header']");
      if (
        footer instanceof HTMLElement &&
        header instanceof HTMLElement &&
        getComputedStyle(footer).display !== "none" &&
        intersects(footer.getBoundingClientRect(), header.getBoundingClientRect())
      ) {
        overlaps.push("site footer | header");
      }
      const studio = document.querySelector("[data-testid='capital-studio']");
      const clipped =
        !(studio instanceof HTMLElement) || studio.scrollHeight > studio.clientHeight + 1;
      const tiny =
        studio instanceof HTMLElement &&
        [...studio.querySelectorAll<HTMLElement>("*")].some((node) => {
          const size = Number.parseFloat(getComputedStyle(node).fontSize);
          return Number.isFinite(size) && size > 0 && size < 14;
        });
      const gaps: string[] = [];
      const paths = [...document.querySelectorAll<SVGPathElement>("[data-testid='funding-path']")];
      for (const path of paths) {
        const sourceId = path.getAttribute("data-source");
        const card = document.querySelector(
          `[data-testid='source-node'][data-source="${sourceId}"]`,
        );
        const goal = document.querySelector("[data-testid='goal-node']");
        if (!(card instanceof HTMLElement) || !(goal instanceof HTMLElement)) {
          gaps.push(`missing anchor ${sourceId ?? ""}`);
          continue;
        }
        const total = path.getTotalLength();
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(total);
        const ctm = path.getScreenCTM();
        if (!ctm || total <= 0) {
          gaps.push(`no geometry ${sourceId ?? ""}`);
          continue;
        }
        const p1 = new DOMPoint(start.x, start.y).matrixTransform(ctm);
        const p2 = new DOMPoint(end.x, end.y).matrixTransform(ctm);
        const cardBox = card.getBoundingClientRect();
        const goalBox = goal.getBoundingClientRect();
        const startDx = Math.abs(p1.x - cardBox.right);
        const startDy = Math.abs(p1.y - (cardBox.top + cardBox.height / 2));
        const endDx = Math.abs(p2.x - goalBox.left);
        const endDy = Math.abs(p2.y - (goalBox.top + goalBox.height / 2));
        if (startDx > 4 || startDy > 4 || endDx > 4 || endDy > 4) {
          gaps.push(
            `${sourceId ?? ""} start ${startDx.toFixed(1)},${startDy.toFixed(1)} end ${endDx.toFixed(1)},${endDy.toFixed(1)}`,
          );
        }
        if (p2.x - p1.x < 80) gaps.push(`${sourceId ?? ""} span ${(p2.x - p1.x).toFixed(1)}`);
        const dash = getComputedStyle(path).strokeDasharray;
        if (dash === "1px, 1px" || dash === "1px") gaps.push(`${sourceId ?? ""} dashed ${dash}`);
      }
      return { overlaps, clipped, tiny, gaps, paths: paths.length };
    });

    expect(report.overlaps, JSON.stringify(viewport)).toEqual([]);
    expect(report.clipped, JSON.stringify(viewport)).toBe(false);
    expect(report.tiny, JSON.stringify(viewport)).toBe(false);
    expect(report.gaps, JSON.stringify(viewport)).toEqual([]);
    expect(report.paths).toBeGreaterThan(0);
  }
});

test("locking a holding reruns the optimizer only when that holding is in the mix", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });

  const scnb = page.locator("[data-symbol='SCN-B']");
  await scnb.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("protect-message")).toContainText("not in the recommended mix");
  await expect(page.locator("[data-symbol='SCN-B']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: /Securities line alone/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Cash and a stock lot/ })).toContainText(
    "$4,840.00",
  );
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-B" })).toHaveCount(0);

  await page.getByTestId("reset-studio").click();
  await expect(page.getByText("$1,873.97").first()).toBeVisible();
  await page.getByRole("radio", { name: /Cash and a stock lot/ }).click();
  await page.locator("[data-symbol='SCN-A']").click();
  await expect(page.getByTestId("protect-message")).toContainText("not in the recommended mix");
  await expect(page.getByTestId("protect-message")).toContainText("picture stays the same");
  await expect(page.getByTestId("funding-diagram")).toContainText("$40,000.00");
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-B" })).toBeVisible();
  await expect(page.getByTestId("locked-out")).toHaveCount(0);
});

test("one click applies the 25% drop and shows the reranked mix", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Jordan")).toHaveCount(0);
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-default.png",
  });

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
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-stress.png",
  });
  await page.locator("[data-symbol='SCN-B']").click();
  await expect(page.getByTestId("protect-message")).toContainText("$1,873.97");
  await expect(page.getByRole("radio", { name: /Securities line alone/ })).toBeChecked();
  await expect(page.getByTestId("source-node").filter({ hasText: "Stock SCN-B" })).toHaveCount(0);
  const span = await page.evaluate(() => {
    const path = document.querySelector("[data-testid='funding-path']");
    if (!(path instanceof SVGPathElement)) return 0;
    const total = path.getTotalLength();
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(total);
    const ctm = path.getScreenCTM();
    if (!ctm) return 0;
    const p1 = new DOMPoint(start.x, start.y).matrixTransform(ctm);
    const p2 = new DOMPoint(end.x, end.y).matrixTransform(ctm);
    return p2.x - p1.x;
  });
  expect(span).toBeGreaterThan(80);
});
