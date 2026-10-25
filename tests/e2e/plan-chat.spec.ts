/**
 * Plan chat on each demo. Sensitive and off-topic questions are refused
 * without a call to the loopback Claude probe.
 */
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { SCOPE_REFUSAL, SENSITIVE_REFUSAL } from "../../lib/planChat/messages";

let hits = 0;
let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    hits += 1;
    req.resume();
    res.writeHead(500, { "content-type": "application/json" });
    res.end("{}");
  });
  await new Promise<void>((resolve) => {
    server.listen(3999, "127.0.0.1", () => resolve());
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test.beforeEach(() => {
  hits = 0;
});

test("Jeronimo explain refuses off-topic and sensitive questions", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  await expectCurrentCopy(page);
  await expectClosedButtonClear(page);
  await askBoth(page);
});

test("Ishayu studio refuses off-topic and sensitive questions", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("capital-studio")).toContainText("Index fund, lot A (stock)");
  await expect(page.getByTestId("capital-studio")).toContainText("Tech stock, lot B (stock)");
  await expectCurrentCopy(page);
  await expectClosedButtonClear(page);
  await askBoth(page);
});

test("custom sandbox refuses off-topic and sensitive questions", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=custom");
  const sandbox = page.getByTestId("custom-situation");
  if ((await sandbox.count()) === 0) {
    test.skip(true, "Custom sandbox is not on this build.");
    return;
  }
  await expect(sandbox).toBeVisible();
  await expect(page.getByTestId("cost-breakdown")).toContainText("Cost of this plan");
  await expectCurrentCopy(page);
  await expectClosedButtonClear(page);
  await askBoth(page);
});

const STALE_COPY = ["BJ's Wholesale Club", "SCN-A", "SCN-B"];

async function expectCurrentCopy(page: import("@playwright/test").Page): Promise<void> {
  const text = await page.locator("body").innerText();
  for (const stale of STALE_COPY) expect(text).not.toContain(stale);
}

/** The closed button must not cover Connect, a footer, or a card. */
async function expectClosedButtonClear(page: import("@playwright/test").Page): Promise<void> {
  const toggle = page.getByTestId("plan-chat-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const report = await page.evaluate(() => {
    const button = document.querySelector("[data-testid=plan-chat-toggle]");
    if (!(button instanceof HTMLElement)) return { overlaps: ["missing button"] };
    const buttonBox = button.getBoundingClientRect();
    const selectors = [
      "[data-testid=connect-extension]",
      "footer",
      "[data-testid=results-bar]",
      "[data-testid=goal-node]",
      "[data-testid=strategy-option]",
      "[data-testid=source-node]",
      "[data-testid=explain-alternative]",
      "[data-testid=cost-breakdown]",
      "[data-testid=diagram-target]",
      "[data-testid=flow-node]",
      "[data-testid=safe-to-spend]",
      "[data-testid=demo-mode-switch]",
    ];
    const overlaps: string[] = [];
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (!(node instanceof HTMLElement) || button.contains(node)) continue;
        const box = node.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) continue;
        const x = Math.min(buttonBox.right, box.right) - Math.max(buttonBox.left, box.left);
        const y = Math.min(buttonBox.bottom, box.bottom) - Math.max(buttonBox.top, box.top);
        if (x > 1 && y > 1) overlaps.push(`${selector}: ${node.innerText.trim().slice(0, 60)}`);
      }
    }
    return { overlaps };
  });
  expect(report.overlaps).toEqual([]);
}

async function askBoth(page: import("@playwright/test").Page): Promise<void> {
  await page.getByTestId("plan-chat-toggle").click();
  await expect(page.getByTestId("plan-chat-panel")).toBeVisible();
  await expect(page.getByTestId("plan-chat-disclaimer")).toHaveText(
    "Educational, not financial advice.",
  );

  await page.getByTestId("plan-chat-input").fill("teach me Python");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SCOPE_REFUSAL);

  await page.getByTestId("plan-chat-input").fill("What is Ishayu's account number?");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SENSITIVE_REFUSAL);
  expect(hits).toBe(0);
}
