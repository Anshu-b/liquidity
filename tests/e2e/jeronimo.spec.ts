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
  await expect(page.getByText(/\bAlex\b/)).toHaveCount(0);
  await expect(page.getByText(/\bJordan\b/)).toHaveCount(0);
  await expect(page.getByText(/\bWholesale\b/)).toHaveCount(0);
  await expect(page.getByText(/party supplies/i)).toHaveCount(0);
  const figure = await page.locator("figure").innerText();
  expect(figure).toContain("$1,800");
  expect(figure).toContain("$6,000");
  expect(figure).toContain("Product illustration using fictional sample numbers");
  expect(figure).not.toMatch(/\$[\d,]+\.\d{2}/);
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
  const switcher = page.getByTestId("demo-switcher");
  await expect(switcher.getByRole("link", { name: "Jeronimo" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(switcher.getByRole("link", { name: "Ishayu" })).toHaveAttribute(
    "href",
    "/demo?studio=ishayu",
  );
  await expect(switcher.getByRole("link", { name: "Your situation" })).toHaveAttribute(
    "href",
    "/demo?studio=custom",
  );
  await expect(page.getByRole("button", { name: "Connect Chrome extension" })).toBeVisible();
  await expect(page.getByTestId("jeronimo-stage")).not.toContainText("Wholesale");
  await expect(page.getByTestId("jeronimo-stage")).not.toContainText(/\bparty\b/i);
  await expect(page.getByTestId("jeronimo-stage")).not.toContainText(/\bAlex\b/);
  await expect(page.getByTestId("jeronimo-stage")).not.toContainText(/\bJordan\b/);
  await expect(page.getByTestId("jeronimo-stage")).not.toContainText(/party supplies/i);
  await page.getByTestId("stage-stress").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "stress");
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

const STAGES = ["problem", "analyze", "reveal", "stress", "explain"] as const;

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
  await page.getByTestId("stage-stress").click();
  await expect(stage).toHaveAttribute("data-stage", "stress");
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
      if (id === "reveal" || id === "stress") {
        await expect(page.getByTestId("capital-flow")).toBeVisible();
        await expect(page.getByTestId("capital-flow")).toHaveAttribute("data-settled", "true");
        await expect(page.getByTestId("analysis-sequence")).toBeVisible();
        await expect.poll(async () => page.evaluate(settledDiagramIssues)).toEqual([]);
        await expect.poll(async () => page.evaluate(pathHits)).toEqual([]);
        await expect.poll(async () => page.evaluate(devIndicatorIssues)).toEqual([]);
      }
      if (id === "stress") {
        await expect(page.getByTestId("nvda-protect")).toBeVisible();
        await expect(page.getByTestId("decision-headline")).toBeVisible();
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
  for (const label of shell.querySelectorAll("[data-flow-amount]")) {
    if (!(label instanceof SVGElement)) continue;
    const box = label.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    const text = (label.textContent ?? "").trim().slice(0, 80);
    leaves.push({ text, x: box.x, y: box.y, w: box.width, h: box.height });
    for (const node of shell.querySelectorAll("[data-node-id]")) {
      if (!(node instanceof HTMLElement)) continue;
      const nodeBox = node.getBoundingClientRect();
      const x = Math.min(box.right, nodeBox.right) - Math.max(box.left, nodeBox.left);
      const y = Math.min(box.bottom, nodeBox.bottom) - Math.max(box.top, nodeBox.top);
      if (x > 1 && y > 1) {
        const name = (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
        overlaps.push(`${text} on ${name}`);
      }
    }
  }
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

/**
 * Drawn paths must stay out of every node they do not connect, and out of the column titles.
 * Samples the rendered stroke centerline in screen pixels.
 */
function pathHits() {
  const hits: string[] = [];
  const nodes = [...document.querySelectorAll("[data-node-id]")].map((element) => {
    const box = element.getBoundingClientRect();
    return { id: element.getAttribute("data-node-id") ?? "", box };
  });
  const headers = [...document.querySelectorAll("[data-diagram-header]")].map((element) => {
    const box = element.getBoundingClientRect();
    return { text: (element.textContent ?? "").trim(), box };
  });
  const paths = [...document.querySelectorAll("g[data-from] path")];
  for (const path of paths) {
    if (!(path instanceof SVGPathElement)) continue;
    const group = path.closest("g[data-from]");
    const from = group?.getAttribute("data-from") ?? "";
    const to = group?.getAttribute("data-to") ?? "";
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) continue;
    const matrix = path.getScreenCTM();
    if (!matrix) continue;
    const steps = 32;
    for (let step = 0; step <= steps; step += 1) {
      const local = path.getPointAtLength((length * step) / steps);
      const screen = new DOMPoint(local.x, local.y).matrixTransform(matrix);
      for (const node of nodes) {
        if (node.id === from || node.id === to) continue;
        const box = node.box;
        if (
          screen.x > box.left + 2 &&
          screen.x < box.right - 2 &&
          screen.y > box.top + 2 &&
          screen.y < box.bottom - 2
        ) {
          hits.push(`${from} → ${to} through ${node.id}`);
        }
      }
      for (const header of headers) {
        const box = header.box;
        if (
          screen.x >= box.left &&
          screen.x <= box.right &&
          screen.y >= box.top &&
          screen.y <= box.bottom
        ) {
          hits.push(`${from} → ${to} through header ${header.text}`);
        }
      }
    }
  }
  return [...new Set(hits)].slice(0, 8);
}

/**
 * The Next.js dev indicator must not paint. Production does not mount it.
 * In dev, `devIndicators: false` leaves an empty portal host with no badge.
 */
function devIndicatorIssues() {
  const portal = document.querySelector("nextjs-portal");
  if (!portal) return [];
  const host = portal.getBoundingClientRect();
  if (host.width > 2 || host.height > 2)
    return [`portal ${Math.round(host.width)}x${Math.round(host.height)}`];
  const root = portal.shadowRoot;
  if (!root) return [];
  const visible = [];
  for (const element of root.querySelectorAll("*")) {
    const box = element.getBoundingClientRect();
    if (box.width > 8 && box.height > 8) visible.push(element.tagName);
  }
  return visible.slice(0, 4);
}

/**
 * After the diagram reports settled: every node is fully opaque, and every
 * drawn path has an amount whose center sits on that path.
 */
function settledDiagramIssues() {
  const root = document.querySelector("[data-testid=capital-flow]");
  if (!(root instanceof HTMLElement)) return ["missing diagram"];
  if (root.getAttribute("data-settled") !== "true") return ["not settled"];
  const issues: string[] = [];
  const drawn = [...root.querySelectorAll("g[data-from]")];
  const drawnPaths = [...root.querySelectorAll("g[data-from] path")].filter(
    (path) => (path.getAttribute("d") ?? "").trim().length > 0,
  );
  if (drawn.length === 0 || drawnPaths.length === 0) issues.push("no drawn paths");
  const bjsNodes = [...root.querySelectorAll("[data-node-id]")].filter((node) =>
    (node.textContent ?? "").includes("BJ's"),
  );
  if (bjsNodes.length !== 1) issues.push(`bjs nodes ${bjsNodes.length}`);
  if (bjsNodes[0]?.getAttribute("data-column") !== "checkout") {
    issues.push("bjs node is not checkout");
  }
  for (const node of root.querySelectorAll("[data-node-id]")) {
    if (!(node instanceof HTMLElement)) continue;
    const opacity = Number(getComputedStyle(node).opacity);
    if (!(opacity >= 0.99)) issues.push(`faded ${node.getAttribute("data-node-id")} ${opacity}`);
  }
  for (const group of drawn) {
    const key = group.getAttribute("data-flow-key") ?? "";
    const label = root.querySelector(`[data-flow-amount="${CSS.escape(key)}"]`);
    if (!(label instanceof SVGElement)) {
      issues.push(`unlabeled ${key}`);
      continue;
    }
    const path = group.querySelector("path");
    if (!(path instanceof SVGPathElement)) {
      issues.push(`no path ${key}`);
      continue;
    }
    const box = label.getBoundingClientRect();
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const length = path.getTotalLength();
    const matrix = path.getScreenCTM();
    if (!matrix || !Number.isFinite(length) || length <= 0) {
      issues.push(`unmeasured ${key}`);
      continue;
    }
    let nearest = Number.POSITIVE_INFINITY;
    const steps = 40;
    for (let step = 0; step <= steps; step += 1) {
      const local = path.getPointAtLength((length * step) / steps);
      const screen = new DOMPoint(local.x, local.y).matrixTransform(matrix);
      const distance = Math.hypot(screen.x - center.x, screen.y - center.y);
      nearest = Math.min(nearest, distance);
    }
    if (nearest > 28) issues.push(`label off path ${key} ${Math.round(nearest)}`);
  }
  return issues.slice(0, 8);
}

/** Visible decision copy must not contain an engine code, an underscore, a cent amount, or an ISO date. */
function decisionIssues() {
  const root = document.querySelector("[data-testid=reveal-stage]");
  if (!(root instanceof HTMLElement)) return ["missing reveal"];
  const issues: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const parent = current.parentElement;
    if (parent?.closest(".sr-only, [data-testid=developer-drawer], input, select, textarea")) {
      current = walker.nextNode();
      continue;
    }
    const text = (current.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length > 0) {
      if (/[A-Z_]{4,}:|never_sell|_/.test(text)) issues.push(`code ${text.slice(0, 80)}`);
      if (/\bcents\b/i.test(text)) issues.push(`cents ${text.slice(0, 80)}`);
      if (/\d{4}-\d{2}-\d{2}/.test(text)) issues.push(`iso ${text.slice(0, 80)}`);
    }
    current = walker.nextNode();
  }
  return issues.slice(0, 8);
}

test("stress test unlocks NVIDIA and keeps the diagram with the plan", async ({ page }) => {
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await expect(page.getByTestId("wordmark")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("demo-home")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("demo-home")).toHaveText("Home");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("final-strategy")).toContainText("$59.15");
  await expect(page.getByTestId("final-strategy")).toContainText("statement by Nov 18");
  await expect(page.getByTestId("final-strategy")).not.toContainText("Oct 24");
  await expect(page.getByTestId("capital-flow")).toContainText("BJ's Brewhouse");
  await expect(page.getByTestId("plan-change")).toHaveCount(0);
  await expect(page.getByTestId("reveal-stage")).toContainText("Sell DROP (stock) + ORCH (ETF)");
  await expect(page.getByTestId("reveal-stage")).toContainText("Sell PEAK (stock)");
  await expect(page.getByTestId("transaction-total")).toContainText(
    "Total cost of this transaction",
  );
  await expect(page.getByTestId("transaction-total")).toContainText("$2,459.15");
  await expect(page.getByTestId("capital-flow")).toHaveAttribute("data-settled", "true");
  await expect(page.getByTestId("capital-flow")).toContainText("DROP (stock)");
  await expect(page.getByTestId("capital-flow")).toContainText("ORCH (ETF)");
  await expect(page.getByTestId("capital-flow")).toContainText("NVIDIA (stock)");
  await expect(page.getByTestId("capital-flow")).not.toContainText("NVDA");
  await expect(page.getByTestId("capital-flow")).not.toContainText(".00");
  await expect(page.getByTestId("capital-flow")).toContainText("Credit card");
  await expect(page.locator("[data-node-id=jeronimo-card]")).toContainText(
    "Limit $5,000 · owed $900",
  );
  await expect(page.locator("[data-node-id=jeronimo-card]")).toContainText(
    "$4,100 free before dinner",
  );
  await expect(page.getByTestId("card-bridge")).toContainText(
    "Card limit $5,000 · owed $900 · $4,100 available before dinner",
  );
  await expect(page.locator("[data-node-id=jeronimo-peak]")).toContainText("PEAK (stock)");
  await expect(page.locator("[data-node-id=jeronimo-peak]")).toContainText("$6,500");
  await expect(page.locator("[data-node-id=jeronimo-peak]")).toContainText("Not used");
  await expect(page.locator("[data-node-id=jeronimo-peak]")).toHaveAttribute("data-unused", "true");
  await expect(page.getByTestId("checkout-funding")).toContainText("At checkout");
  await expect(page.getByTestId("later-funding")).not.toContainText("At checkout");
  await expect(page.getByTestId("later-funding")).toContainText("On Oct 24");
  await expect(page.getByTestId("later-funding")).not.toContainText("Later · Oct 24");
  await expect(page.getByTestId("later-funding")).toContainText("$2,535");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$2,400 statement");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$380 Card statement");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$900 Rent");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$55 Phone");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$1,200 Paycheck");
  await expect(page.locator("[data-column=checkout]")).toContainText("$2,400");
  await expect(page.locator("[data-column=checkout]")).not.toContainText("$2,400.00");
  await expect(page.locator("[data-column=checkout]")).toContainText("BJ's Brewhouse");
  await expect(page.locator("[data-column=checkout]")).toHaveAttribute(
    "aria-label",
    /BJ's Restaurant & Brewhouse/,
  );
  await expect(page.locator("[data-node-id]").filter({ hasText: "BJ's" })).toHaveCount(1);
  await expect(page.locator("g[data-from]")).not.toHaveCount(0);
  await expect(page.locator("[data-node-id]")).not.toHaveCount(0);
  await expect(page.locator("[data-column=later]")).toContainText("Card statement");
  await expect(page.locator("[data-column=later]")).toContainText("Nov 18");
  await expect(page.locator("[data-column=later]")).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  await expect(page.locator("[data-column=later]")).not.toContainText("Wholesale");
  await expect(page.locator("[data-column=later]")).not.toContainText("BJ's");
  await expect(page.getByTestId("flow-legend")).toBeVisible();
  await expect(page.getByTestId("flow-legend")).not.toContainText("Dashed copper");
  await expect.poll(async () => page.evaluate(settledDiagramIssues)).toEqual([]);
  await expect.poll(async () => page.evaluate(decisionIssues)).toEqual([]);
  await expect.poll(async () => page.evaluate(pathHits)).toEqual([]);
  await expect.poll(async () => page.evaluate(devIndicatorIssues)).toEqual([]);
  await page.getByTestId("stage-stress").click();
  await expect(page.getByTestId("nvda-protect")).toBeVisible();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await expect(page.getByTestId("decision-headline")).toBeVisible();
  await expect(page.getByTestId("analysis-sequence")).toBeVisible();
  await expect(page.getByTestId("final-strategy")).toContainText("$0.05", { timeout: 15_000 });
  await expect(page.getByTestId("twist-transition")).toContainText("Now sold: NVIDIA");
  await expect(page.getByTestId("twist-transition")).toContainText(
    "Cost fell from $59.15 to $0.05.",
  );
  await expect(page.getByTestId("twist-transition")).toContainText(
    "The tax is zero because a loss reduces the gain, and a loss does not create a refund.",
  );
  await expect(page.getByTestId("twist-transition")).toContainText(
    "The $0.05 that remains is forgone savings yield.",
  );
  await expect(page.getByTestId("twist-transition")).not.toContainText("sells at a loss");
  await expect(page.getByTestId("final-strategy")).toContainText("statement by Nov 18");
  await expect(page.getByTestId("capital-flow")).toContainText("NVIDIA (stock)");
  await expect(page.getByTestId("capital-flow")).not.toContainText("NVDA");
  await expect(page.getByTestId("checkout-funding")).toContainText("At checkout");
  await expect(page.getByTestId("later-funding")).not.toContainText("At checkout");
  await expect(page.getByTestId("later-funding-breakdown")).toContainText("$2,400 statement");
  await expect(page.getByTestId("plan-change")).toContainText("$59.15");
  await expect(page.getByTestId("plan-change")).toContainText("$0.05");
  await expect(page.getByTestId("plan-change")).toContainText("NVIDIA");
  await expect(page.getByTestId("plan-change")).toContainText("NVIDIA is no longer locked");
  await expect(page.getByTestId("reveal-stage")).toContainText(
    "Sell DROP (stock) + NVIDIA (stock)",
  );
  await expect(page.getByTestId("capital-flow")).toHaveAttribute("data-settled", "true");
  await expect(page.locator("g[data-from]")).not.toHaveCount(0);
  await expect(page.locator("[data-node-id]").filter({ hasText: "BJ's" })).toHaveCount(1);
  await expect(page.locator("[data-column=checkout]")).toContainText("$2,400");
  await expect(page.locator("[data-column=checkout]")).not.toContainText("$2,400.00");
  await expect(page.locator("[data-column=later]")).toContainText("Card statement");
  await expect(page.locator("[data-column=later]")).toContainText("Nov 18");
  await expect(page.locator("[data-column=later]")).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  await expect(page.locator("[data-column=later]")).not.toContainText("Wholesale");
  await expect(page.locator("[data-column=later]")).not.toContainText("BJ's");
  await expect.poll(async () => page.evaluate(settledDiagramIssues)).toEqual([]);
  await expect(page.getByTestId("later-funding")).toContainText("Later funding totals");
  await expect(page.getByTestId("why-not")).toBeVisible();
  await expect(page.getByText("Checking then savings")).toBeHidden();
  await expect.poll(async () => page.evaluate(pathHits)).toEqual([]);
  await expect.poll(async () => page.evaluate(decisionIssues)).toEqual([]);
  await expect
    .poll(async () => page.evaluate(layoutIssues))
    .toEqual({
      overlaps: [],
      clipped: [],
      scrollers: [],
    });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await expect(page.getByTestId("decision-headline")).toBeVisible();
  await expect(page.getByTestId("nvda-protect")).toBeVisible();
  await expect.poll(async () => page.evaluate(pathHits)).toEqual([]);
  await expect
    .poll(async () => page.evaluate(layoutIssues))
    .toEqual({
      overlaps: [],
      clipped: [],
      scrollers: [],
    });
});

test("explain follows the stress toggle and the chat posts that plan", async ({ page }) => {
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const posts: { protectNvda?: boolean; stage?: string }[] = [];
  await page.route("**/api/plan-chat", async (route) => {
    const body = route.request().postDataJSON() as { protectNvda?: boolean; stage?: string };
    posts.push({ protectNvda: body.protectNvda, stage: body.stage });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "answered", answer: "Grounded." }),
    });
  });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("reveal-stage")).toContainText("Sell DROP (stock) + ORCH (ETF)");
  await expect(page.getByTestId("final-strategy")).toContainText("$59.15");
  await page.getByTestId("plan-chat-toggle").click();
  await page.getByTestId("plan-chat-input").fill("What fees are included?");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer")).toHaveText("Grounded.");
  expect(posts.at(-1)).toMatchObject({ stage: "reveal", protectNvda: true });
  await page.getByTestId("plan-chat-panel").getByRole("button", { name: "Close" }).click();

  await page.getByTestId("stage-stress").click();
  await expect(page.getByTestId("final-strategy")).toContainText("$0.05", { timeout: 15_000 });
  await expect(page.getByTestId("reveal-stage")).toContainText(
    "Sell DROP (stock) + NVIDIA (stock)",
  );
  await page.getByTestId("stage-explain").click();
  await expect(page.getByTestId("explain-verdict")).toContainText(
    "Sell DROP (stock) + NVIDIA (stock)",
  );
  await expect(page.getByTestId("explain-verdict")).toContainText("$0.05");
  await expect(page.getByTestId("explain-verdict")).not.toContainText(
    "Sell DROP (stock) + ORCH (ETF)",
  );
  await page.getByTestId("plan-chat-toggle").click();
  await page.getByTestId("plan-chat-input").fill("What fees are included?");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText("Grounded.");
  expect(posts.at(-1)).toMatchObject({ stage: "explain", protectNvda: false });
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
  await page.getByTestId("stage-stress").click();
  await page.getByTestId("market-shock").selectOption("0.2");
  await expect(page.getByTestId("stress-status")).toContainText(
    "The engine found a feasible way to pay.",
    { timeout: 10_000 },
  );
  await page.waitForTimeout(1800);
  await expect(page.getByTestId("stress-status")).toContainText(
    "The engine found a feasible way to pay.",
  );
  await expect(page.getByText(INFEASIBLE_HEADLINE)).toHaveCount(0);
});
