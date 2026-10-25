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
  await expect(page.getByTestId("reveal-stage")).toContainText("Sell DROP (stock) + ORCH (ETF)");
  await page.getByTestId("why-not").locator("summary").click();
  await expect(page.getByTestId("why-not")).toContainText("Sell PEAK (stock)");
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
  expect(collapsed).toContain("Sell DROP (stock) + ORCH (ETF)");
  expect(collapsed).toContain("BJ's Restaurant & Brewhouse");
  expect(collapsed).not.toContain("Wholesale");
  expect(collapsed).not.toContain("simulated run");
  await expect(page.getByTestId("explain-activity")).toContainText(
    "ways to pay for the group dinner at BJ's",
  );
  await expect(page.getByTestId("explain-verdict")).toContainText(
    "the $2,400 group dinner at BJ's Restaurant & Brewhouse",
  );
  await expect(page.getByTestId("explain-activity")).toContainText("NVIDIA (stock)");
  expect(collapsed).not.toMatch(/\bparty\b/i);
  const headerGap = await page.evaluate(() => {
    const header = document.querySelector("[data-testid=jeronimo-stage] header");
    const kicker = document.querySelector("[data-testid=explain-kicker]");
    if (!(header instanceof HTMLElement) || !(kicker instanceof HTMLElement)) return -1;
    return kicker.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
  });
  expect(headerGap).toBeGreaterThanOrEqual(12);
  expect(collapsed).toContain("No complete plan");
  expect(collapsed).not.toContain("Not computed");
  expect(collapsed).toContain("short of your safety cushion");

  const placement = await page.evaluate(() => {
    const stage = document.querySelector("[data-testid=explain-stage]");
    const block = document.querySelector("[data-testid=how-we-chose] > div");
    if (!(stage instanceof HTMLElement) || !(block instanceof HTMLElement)) return null;
    const stageBox = stage.getBoundingClientRect();
    const blockBox = block.getBoundingClientRect();
    return {
      above: blockBox.top - stageBox.top,
      below: stageBox.bottom - blockBox.bottom,
    };
  });
  expect(placement).not.toBeNull();
  expect(placement?.above ?? 0).toBeGreaterThan(24);
  expect(placement?.below ?? 0).toBeGreaterThan(24);

  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const contrast = await page.evaluate(settledContrast);
  expect(contrast.failures).toEqual([]);
  expect(contrast.checked).toBeGreaterThan(8);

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
 * Contrast of settled Explain text. Alpha is composited over the painted background.
 * A failure is text below WCAG AA for its size, or an ancestor still fading.
 * Helpers stay inside this function because Playwright sends only this body to the page.
 */
function settledContrast() {
  function parseColor(value: string): [number, number, number, number] | null {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (match?.[1]) {
      const parts = match[1]
        .split(/[,\s/]+/)
        .filter(Boolean)
        .map(Number);
      const [red, green, blue, alpha] = parts;
      if (red === undefined || green === undefined || blue === undefined) return null;
      return [red, green, blue, alpha ?? 1];
    }
    const modern = value.match(
      /color\(\s*srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)(?:\s*\/\s*([0-9.]+))?/,
    );
    if (!modern) return null;
    const scale = (channel: string) => {
      const amount = Number(channel);
      return amount <= 1 ? Math.round(amount * 255) : Math.round(amount);
    };
    return [
      scale(modern[1] ?? "0"),
      scale(modern[2] ?? "0"),
      scale(modern[3] ?? "0"),
      Number(modern[4] ?? 1),
    ];
  }

  function composite(
    color: [number, number, number, number] | null,
    background: [number, number, number],
  ): [number, number, number] {
    if (!color) return background;
    const alpha = color[3];
    return [
      color[0] * alpha + background[0] * (1 - alpha),
      color[1] * alpha + background[1] * (1 - alpha),
      color[2] * alpha + background[2] * (1 - alpha),
    ];
  }

  function backgroundOf(element: HTMLElement): [number, number, number] {
    const layers: [number, number, number, number][] = [];
    let node: HTMLElement | null = element;
    while (node) {
      const parsed = parseColor(getComputedStyle(node).backgroundColor);
      if (parsed && parsed[3] > 0) layers.push(parsed);
      if (parsed && parsed[3] > 0.99) break;
      node = node.parentElement;
    }
    let painted: [number, number, number] = [246, 247, 242];
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const layer = layers[index];
      if (!layer) continue;
      painted = composite(layer, painted);
    }
    return painted;
  }

  function contrast(
    foreground: [number, number, number],
    background: [number, number, number],
  ): number {
    const light = (channel: number) => {
      const value = channel / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: [number, number, number]) =>
      0.2126 * light(rgb[0]) + 0.7152 * light(rgb[1]) + 0.0722 * light(rgb[2]);
    const a = luminance(foreground);
    const b = luminance(background);
    const [high, low] = a > b ? [a, b] : [b, a];
    return (high + 0.05) / (low + 0.05);
  }

  const root = document.querySelector("[data-testid=explain-stage]");
  if (!(root instanceof HTMLElement)) return { checked: 0, failures: ["missing explain stage"] };
  const failures: string[] = [];
  let checked = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let current = walker.nextNode();
  while (current) {
    const element = current as HTMLElement;
    current = walker.nextNode();
    if (!(element instanceof HTMLElement)) continue;
    if (element.closest(".sr-only")) continue;
    const text = (element.innerText ?? "").trim();
    if (!text) continue;
    const childWithText = [...element.children].some(
      (child) => child instanceof HTMLElement && (child.innerText ?? "").trim().length > 0,
    );
    if (childWithText) continue;
    checked += 1;
    let opacity = 1;
    let node: HTMLElement | null = element;
    while (node) {
      opacity *= Number(getComputedStyle(node).opacity);
      node = node.parentElement;
    }
    if (opacity < 0.99) {
      failures.push(`${text.slice(0, 40)} opacity ${opacity.toFixed(2)}`);
      continue;
    }
    const style = getComputedStyle(element);
    const bg = backgroundOf(element);
    const fg = composite(parseColor(style.color), bg);
    const ratio = contrast(fg, bg);
    const size = Number.parseFloat(style.fontSize);
    const bold = Number.parseInt(style.fontWeight, 10) >= 700;
    const minimum = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio < minimum) {
      failures.push(`${text.slice(0, 48)} ${ratio.toFixed(2)} ${style.color}`);
    }
  }
  return { checked, failures: failures.slice(0, 8) };
}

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
