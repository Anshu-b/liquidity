/**
 * Site pairing code, then the extension complete and purchase-impact calls.
 * The dev server allowlists the unpacked extension origin. No Chrome binary is launched.
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEV_EXTENSION_ID } from "../../extension/src/config";

const EXTENSION_ORIGIN = `chrome-extension://${DEV_EXTENSION_ID}`;

const purchase = {
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 42800,
  currency: "USD",
  amountKind: "item_price",
  taxAndShippingIncluded: "unknown",
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-25",
};

test("Jeronimo's popover describes the sample card workspace", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const paired = await pairFrom(page, "/demo", "jeronimo");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Jeronimo's sample workspace. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
  );
  expect(paired.personaId).toBe("alex");
  expect(await contentOverlaps(page)).toEqual([]);
  await expect.poll(async () => overlappingCopy(page)).toEqual([]);
  await shot(page, "pair-jeronimo");
});

test("the custom sandbox popover describes your sandbox", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const paired = await pairFrom(page, "/demo?studio=custom", "custom");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Your sandbox. It has checking, savings, a card, and a brokerage account. Your real accounts are never connected.",
  );
  await expect(page.getByTestId("extension-pair-note")).toHaveText(/^Your sandbox\./);
  expect(paired.personaId).toBe("alex");
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("flow-node").first()).toBeVisible();
  await assertUnderConnect(page);
  expect(await contentOverlaps(page)).toEqual([]);
  await expect.poll(async () => overlappingCopy(page), { timeout: 15_000 }).toEqual([]);
  await shot(page, "pair-custom");
});

test("Capital Studio's popover describes the sample studio workspace", async ({ page }) => {
  const paired = await pairFrom(page, "/demo?studio=jordan", "jordan");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Ishayu's sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.",
  );
  expect(paired.personaId).toBe("jordan");
  await expect(page.getByTestId("goal-node")).toBeVisible();
  await expect(page.getByTestId("strategy-option").first()).toBeVisible();
  await assertUnderConnect(page);
  expect(await contentOverlaps(page)).toEqual([]);
  await expect.poll(async () => overlappingCopy(page)).toEqual([]);
});

test("Ishayu's screen posts its own screen and shows the sample studio workspace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const paired = await pairFrom(page, "/demo?studio=ishayu", "ishayu");
  await expect(page.getByTestId("connect-extension")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$40,000");
  await expect(page.getByTestId("extension-pair-note")).toHaveText(
    "Ishayu's sample workspace. It has checking, savings, a brokerage account, crypto, and a line of credit. Your real accounts are never connected.",
  );
  expect(paired.personaId).toBe("jordan");
  await expect(page.getByTestId("goal-node")).toBeVisible();
  await expect(page.getByTestId("strategy-option").first()).toBeVisible();
  await assertUnderConnect(page);
  expect(await contentOverlaps(page)).toEqual([]);
  await expect.poll(async () => overlappingCopy(page)).toEqual([]);
  await shot(page, "pair-ishayu");
});

const RETIRED_COPY = [
  { label: "Alex", pattern: /\bAlex\b/ },
  { label: "Jordan", pattern: /\bJordan\b/ },
  { label: "BJ's Wholesale", pattern: /BJ['’]s Wholesale/i },
  { label: "party supplies", pattern: /party supplies/i },
] as const;

test("landing and demo copy omit retired names and the old party story", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const surfaces = ["/", "/demo", "/demo?studio=ishayu", "/demo?studio=custom"] as const;
  for (const path of surfaces) {
    await page.goto(path);
    if (path !== "/") {
      await page.getByRole("button", { name: "Connect Chrome extension" }).click();
      await expect(page.getByTestId("extension-pair-note")).toBeVisible();
    }
    const copy = await visibleCopy(page);
    for (const banned of RETIRED_COPY) {
      expect(copy, `${path} contains ${banned.label}`).not.toMatch(banned.pattern);
    }
  }
});

test("a failed copy is muted helper text", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
  });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Connect Chrome extension" }).click();
  await page.getByRole("button", { name: "Copy code" }).click();
  const help = page.getByTestId("extension-pair-copy-help");
  await expect(help).toHaveText("Copy the code from the line above.");
  await expect(help).toHaveClass(/text-muted/);
  await expect(help).not.toHaveClass(/text-error/);
});

async function pairFrom(page: Page, path: string, screen: string): Promise<{ personaId?: string }> {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(path);
  const started = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().includes("/api/extension/pair/start"),
  );
  await page.getByRole("button", { name: "Connect Chrome extension" }).click();
  expect((await started).postDataJSON()).toEqual({ screen });
  const code = (await page.getByTestId("extension-pair-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const expiry = page.getByTestId("extension-pair-expiry");
  await expect(expiry).toHaveText(/^Expires in \d+ min\.$/);
  await expect(expiry).not.toContainText(/\d{1,2}:\d{2}/);
  await expect(expiry).not.toContainText("AM");
  await expect(expiry).not.toContainText("PM");
  await expect(page.getByLabel("Chrome extension pairing code")).not.toContainText("token");
  await page.getByRole("button", { name: "Copy code" }).click();

  const completed = await page.request.post("/api/extension/pair/complete", {
    data: { code },
    headers: { origin: EXTENSION_ORIGIN },
  });
  expect(completed.ok()).toBeTruthy();
  const paired = (await completed.json()) as {
    token?: string;
    personaId?: string;
    scope?: string;
  };
  expect(paired.token).toMatch(/^[a-f0-9]{64}$/);
  expect(paired.scope).toBe("purchase_impact");
  expect(completed.headers()["access-control-allow-origin"]).toBe(EXTENSION_ORIGIN);

  const impact = await page.request.post("/api/purchase-impact", {
    data: { purchase, paymentMethod: "credit_card" },
    headers: {
      authorization: `Bearer ${paired.token}`,
      origin: EXTENSION_ORIGIN,
    },
  });
  expect(impact.ok()).toBeTruthy();
  const preview = (await impact.json()) as { affordability?: string };
  expect(preview.affordability).toBeTruthy();
  expect(impact.headers()["access-control-allow-origin"]).toBe(EXTENSION_ORIGIN);
  return paired;
}

/** Header pairing cards sit in flow under Connect Chrome extension. */
async function assertUnderConnect(page: Page): Promise<void> {
  const button = await page.getByTestId("connect-extension").boundingBox();
  const popover = await page.getByTestId("extension-pair-popover").boundingBox();
  expect(button).not.toBeNull();
  expect(popover).not.toBeNull();
  if (!button || !popover) return;
  expect(popover.y).toBeGreaterThanOrEqual(button.y + button.height - 2);
  expect(popover.x).toBeLessThanOrEqual(button.x + 4);
  expect(popover.x + popover.width).toBeGreaterThan(button.x);
  const clipped = await page.evaluate(() => {
    const studio = document.querySelector(
      "[data-testid='capital-studio'], [data-testid='custom-situation']",
    );
    return studio instanceof HTMLElement && studio.scrollHeight > studio.clientHeight + 1;
  });
  expect(clipped).toBe(false);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}.png` });
}

/** Text a reader can see, including the open pairing popover and its accessible name. */
async function visibleCopy(page: Page): Promise<string> {
  return page.evaluate(() => {
    const labeled = [...document.querySelectorAll("[aria-label], [alt], [title]")]
      .map((element) =>
        ["aria-label", "alt", "title"]
          .map((name) => element.getAttribute(name) ?? "")
          .filter((value) => value.length > 0)
          .join("\n"),
      )
      .join("\n");
    return `${document.body.innerText}\n${labeled}`;
  });
}

/** Visible text outside the pairing card must not sit under the card. */
async function overlappingCopy(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const popover = document.querySelector("[data-testid='extension-pair-popover']");
    if (!(popover instanceof HTMLElement)) return ["missing popover"];
    const box = popover.getBoundingClientRect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits: string[] = [];
    let node = walker.nextNode();
    while (node) {
      const current = node;
      node = walker.nextNode();
      if (popover.contains(current)) continue;
      const text = current.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(current);
      for (const rect of range.getClientRects()) {
        const overlaps =
          rect.width > 1 &&
          rect.height > 1 &&
          rect.left < box.right - 1 &&
          rect.right > box.left + 1 &&
          rect.top < box.bottom - 1 &&
          rect.bottom > box.top + 1;
        if (overlaps) hits.push(text.slice(0, 80));
      }
    }
    return hits;
  });
}

/**
 * The pairing card and any persona switch must miss bars, nodes, cards, and the funding line.
 * A missing group is skipped. A screen with none of them fails.
 */
async function contentOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    function intersects(a: DOMRect, b: DOMRect): boolean {
      return (
        a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
      );
    }
    function boxOf(element: Element): DOMRect {
      const rect = element.getBoundingClientRect();
      const testId = element.getAttribute("data-testid");
      if ((testId === "funding-path" || testId === "funding-line") && rect.height < 12) {
        const mid = (rect.top + rect.bottom) / 2;
        return new DOMRect(rect.x, mid - 6, rect.width, 12);
      }
      return rect;
    }
    const popover = document.querySelector("[data-testid='extension-pair-popover']");
    if (!(popover instanceof HTMLElement)) return ["missing popover"];
    const popBox = popover.getBoundingClientRect();
    if (popBox.width < 8 || popBox.height < 8) return ["popover has no box"];
    if (
      popBox.left < -1 ||
      popBox.top < -1 ||
      popBox.right > window.innerWidth + 1 ||
      popBox.bottom > window.innerHeight + 1
    ) {
      return ["popover outside the viewport"];
    }
    const groups: [string, string][] = [
      ["bars", "balance-bars"],
      ["source", "source-node"],
      ["goal", "goal-node"],
      ["card", "strategy-option"],
      ["line", "funding-path"],
      ["line", "funding-line"],
      ["node", "flow-node"],
      ["target", "diagram-target"],
      ["card", "recommendation"],
    ];
    const targets: [string, DOMRect][] = [];
    for (const [name, testId] of groups) {
      for (const element of document.querySelectorAll(`[data-testid='${testId}']`)) {
        targets.push([name, boxOf(element)]);
      }
    }
    for (const element of document.querySelectorAll(
      "[data-testid='studio-chips'] > *, [data-snapshot], [data-testid='safe-to-spend']",
    )) {
      targets.push(["chips", boxOf(element)]);
    }
    if (targets.length === 0) return ["no content targets"];
    const controls: [string, DOMRect][] = [["popover", popBox]];
    const hits: string[] = [];
    for (const element of document.querySelectorAll("[data-testid='demo-mode-switch']")) {
      const box = element.getBoundingClientRect();
      controls.push(["switch", box]);
      if (intersects(popBox, box)) hits.push("popover:switch");
    }
    for (const [control, controlBox] of controls) {
      for (const [name, target] of targets) {
        if (intersects(controlBox, target)) hits.push(`${control}:${name}`);
      }
    }
    return hits;
  });
}
