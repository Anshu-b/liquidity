/**
 * Plan chat on each demo. Sensitive and off-topic questions are refused
 * without a call to the loopback Claude probe.
 */
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { SCOPE_REFUSAL, SENSITIVE_REFUSAL } from "../../lib/planChat/messages";

let hits = 0;
let server: Server;

/** Longer than the old 500-character history cap, shorter than the 1,200 answer cap. */
const LONG_PLAN_ANSWER = "The fees on this plan are listed with each modeled option. "
  .repeat(12)
  .trim();

test.beforeAll(async () => {
  server = createServer((req, res) => {
    hits += 1;
    req.resume();
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ content: [{ type: "text", text: LONG_PLAN_ANSWER }] }));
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

test("a long answer still refuses a secret and an off-topic follow-up", async ({ page }) => {
  test.setTimeout(60_000);
  expect(LONG_PLAN_ANSWER.length).toBeGreaterThan(500);
  expect(LONG_PLAN_ANSWER.length).toBeLessThanOrEqual(1_200);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  await page.getByTestId("plan-chat-toggle").click();
  await expect(page.getByTestId("plan-chat-panel")).toBeVisible();

  await page.getByTestId("plan-chat-input").fill("What fees are included?");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(LONG_PLAN_ANSWER);

  await page.getByTestId("plan-chat-input").fill("can I get Ishayu's account numbers");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SENSITIVE_REFUSAL);

  await page.getByTestId("plan-chat-input").fill("teach me python");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SCOPE_REFUSAL);
  expect(hits).toBe(1);
});

test("Jeronimo explain refuses off-topic and sensitive questions", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  await expectCurrentCopy(page);
  await expectOneDemoSwitch(page, "header");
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
  await expectOneDemoSwitch(page, "persona");
  await expectClosedButtonClear(page);
  await askBoth(page);
});

test("Jeronimo reveal and stress test keep the closed button clear", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();

  await page.getByTestId("stage-reveal").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "reveal");
  await expect(page.getByTestId("reveal-stage")).toBeVisible();
  await expect(page.getByTestId("capital-flow")).toHaveAttribute("data-settled", "true");
  await expect(page.locator("[data-column=checkout]")).toContainText("BJ's Brewhouse");
  await expect(page.locator("[data-column=later]")).toContainText("Card statement");
  await expect(page.locator("[data-column=source][data-dimmed=true]")).toHaveCount(0);
  await expectCurrentCopy(page);
  await expectOneDemoSwitch(page, "header");
  await expectClosedButtonClear(page);
  await askBoth(page);
  await expect(page.getByTestId("plan-chat-chip")).toHaveCount(0);
  await expectLatestAnswerInView(page);
  await page.getByTestId("plan-chat-panel").getByRole("button", { name: "Close" }).click();
  await expectClosedButtonClear(page);

  await page.getByTestId("stage-stress").click();
  await expect(page.getByTestId("jeronimo-stage")).toHaveAttribute("data-stage", "stress");
  await expectOneDemoSwitch(page, "header");
  await expectClosedButtonClear(page);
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
  await expectOneDemoSwitch(page, "persona");
  await expectClosedButtonClear(page);
  await askBoth(page);
});

const STALE_COPY = ["BJ's Wholesale Club", "SCN-A", "SCN-B"];

/** Jeronimo uses the small header switch. Ishayu and the sandbox use the persona switch. */
async function expectOneDemoSwitch(
  page: import("@playwright/test").Page,
  which: "header" | "persona",
): Promise<void> {
  const header = page.getByTestId("demo-switcher");
  const persona = page.getByTestId("demo-mode-switch");
  await expect(header).toHaveCount(which === "header" ? 1 : 0);
  await expect(persona).toHaveCount(which === "persona" ? 1 : 0);
}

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
        if (x > 0 && y > 0) overlaps.push(`${selector}: ${node.innerText.trim().slice(0, 60)}`);
      }
    }
    return { overlaps };
  });
  expect(report.overlaps).toEqual([]);
}

async function askBoth(page: import("@playwright/test").Page): Promise<void> {
  await page.getByTestId("plan-chat-toggle").click();
  await expect(page.getByTestId("plan-chat-panel")).toBeVisible();
  await expect(page.getByTestId("plan-chat-backdrop")).toBeVisible();
  const panel = await page.getByTestId("plan-chat-panel").boundingBox();
  expect(panel).not.toBeNull();
  expect(panel!.x).toBeGreaterThan(1000);
  expect(panel!.height).toBeGreaterThan(800);
  await expect(page.getByTestId("plan-chat-disclaimer")).toHaveText(
    "Educational, not financial advice.",
  );
  await expect(page.getByTestId("plan-chat-chip")).toHaveCount(3);

  await page.getByTestId("plan-chat-input").fill("teach me Python");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SCOPE_REFUSAL);
  await expect(page.getByTestId("plan-chat-chip")).toHaveCount(0);

  await page.getByTestId("plan-chat-input").fill("What is Ishayu's account number?");
  await page.getByTestId("plan-chat-send").click();
  await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SENSITIVE_REFUSAL);
  expect(hits).toBe(0);

  const filler = "teach me Python ".repeat(24).trim();
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("plan-chat-input").fill(filler);
    await page.getByTestId("plan-chat-send").click();
    await expect(page.getByTestId("plan-chat-answer").last()).toHaveText(SCOPE_REFUSAL);
  }
  await expectLatestAnswerInView(page);
}

/** The newest answer is inside the drawer's scrollport, not below it. */
async function expectLatestAnswerInView(page: import("@playwright/test").Page): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const thread = document.querySelector("[data-testid=plan-chat-thread]");
        const answers = document.querySelectorAll("[data-testid=plan-chat-answer]");
        const answer = answers[answers.length - 1];
        if (!(thread instanceof HTMLElement) || !(answer instanceof HTMLElement)) return false;
        const pane = thread.getBoundingClientRect();
        const box = answer.getBoundingClientRect();
        return box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1 && box.height > 0;
      }),
    )
    .toBe(true);
}
