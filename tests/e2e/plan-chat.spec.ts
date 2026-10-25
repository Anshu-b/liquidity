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
  await askBoth(page);
});

test("Ishayu studio refuses off-topic and sensitive questions", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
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
  await askBoth(page);
});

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
