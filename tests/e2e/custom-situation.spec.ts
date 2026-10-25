/**
 * Custom sandbox at 1440×900. The engine runs in the dev server.
 * Presets only fill inputs.
 */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { formatScenarioDate, losAngelesDate } from "../../lib/custom/situation";

const ARTIFACTS = "/opt/cursor/artifacts";

test.beforeEach(async ({ page }) => {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.addInitScript(() => window.localStorage.clear());
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("default situation renders a plan without page scroll or overlap", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await expect(page.getByRole("heading", { name: "Try your own situation" })).toBeVisible();
  await expect(page.getByTestId("wordmark")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("demo-home")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("demo-home")).toHaveText("Home");
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("recommendation")).toContainText("cash");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("upcoming paychecks");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("bonus");
  await expect(page.getByTestId("stress-note")).toHaveText(
    "Reruns the plan with investments down 25%.",
  );
  await expect(
    page.getByTestId("custom-inputs").getByTestId("dollar-prefix").first(),
  ).toBeVisible();
  await expect(page.getByTestId("scenario-date")).toHaveText(formatScenarioDate(losAngelesDate()));
  const due = page.getByTestId("cost-breakdown");
  await expect(due).toContainText("Purchase");
  await expect(due).toContainText("$2,400");
  await expect(due).toContainText("Card balance");
  await expect(due).toContainText("$900");
  await expect(due).toContainText(/Rent\s*[x×]6/);
  await expect(due).toContainText("$11,400");
  await expect(page.getByTestId("connect-extension")).toBeVisible();
  await expectFeasibleTruth(page);
  await expectBarClear(page);
  await page.getByTestId("results-scroll").evaluate((element) => {
    element.scrollTop = 0;
  });
  const size = await page.getByTestId("recommendation").evaluate((element) => {
    return Number.parseFloat(getComputedStyle(element).fontSize);
  });
  expect(size).toBeGreaterThanOrEqual(14);
  await expectNoOverlap(page);
  await expectFullContrast(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-default-1440x900.png` });
});

test("the $25 preset stays on cash", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-small").click();
  const recommendation = page.getByTestId("recommendation");
  await expect(recommendation).toContainText("Pay $25 from checking today", { timeout: 30_000 });
  await expect(recommendation).toHaveAttribute("data-uses-borrowing", "false");
  await expect(recommendation).toHaveAttribute("data-uses-sale", "false");
  const asOf = await page.getByTestId("scenario-date").innerText();
  await expect(page.getByTestId("funding-diagram")).not.toContainText(/Sell|Borrow/);
  await expect(page.getByTestId("funding-diagram")).toContainText("Checking");
  await expect(page.getByTestId("funding-diagram")).toContainText("$25");
  await expect(page.getByTestId("funding-diagram")).toContainText(asOf);
  await expectFeasibleTruth(page);
  await expectNoOverlap(page);
  await expectFullContrast(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-25-1440x900.png` });
  await page.getByTestId("stress-toggle").click();
  await expect(page.getByTestId("recommendation")).toContainText("Pay $25 from checking today", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stress-impact")).toContainText("doesn't use investments");
  await expect(page.getByTestId("stress-impact")).toContainText(
    "Investments fell from $39,000 to $29,250.",
  );
  await expect(page.getByTestId("stress-note")).toHaveText(
    "Investments fell from $39,000 to $29,250.",
  );
});

test("the $10M preset is infeasible and does not say funded", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-impossible").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "The shortfall is $9,999,000",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("recommendation")).toContainText(
    "would still leave $9,999,000 unpaid",
  );
  await expect(page.getByTestId("shortfall")).toContainText(/\$[0-9,]+/);
  await expect(page.getByTestId("cost-total")).toHaveCount(0);
  await expect(page.getByTestId("custom-results")).not.toContainText(/\bfunded\b/i);
  await expect(page.getByTestId("net-worth")).toContainText("$1,000");
  await expect(page.getByTestId("flow-note").nth(0)).toHaveText("already in checking");
  await expect(page.getByTestId("funding-diagram")).toContainText("transfer settles");
  await expect(page.getByTestId("funding-diagram")).toContainText("sale settles");
  await expectNoOverlap(page);
  await expectFullContrast(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-10m-1440x900.png` });
  await page.getByTestId("stress-toggle").click();
  await expect(page.getByTestId("stress-impact")).toContainText("The 25% drop changed this plan.", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stress-impact")).toContainText(
    "Investments fell from $300 to $225.",
  );
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$9,999,075");
  await expect(page.getByTestId("stress-note")).toHaveText("Investments fell from $300 to $225.");
});

test("a 25% drop restates the invested balance sheet", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await expect(page.getByTestId("net-worth")).toContainText("Balance sheet today $60,600", {
    timeout: 30_000,
  });
  await page.getByTestId("stress-toggle").click();
  await expect(page.getByTestId("net-worth")).toContainText("Balance sheet after drop $50,850", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stress-impact")).toContainText(
    "Your plan doesn't use investments, so a 25% drop doesn't change it.",
  );
  await expect(page.getByTestId("stress-impact")).toContainText(
    "Investments fell from $39,000 to $29,250.",
  );
  await expect(page.getByTestId("stress-note")).toHaveText(
    "Investments fell from $39,000 to $29,250.",
  );
  await expect(page.getByTestId("recommendation")).toContainText("cash");
  await expect(page.getByTestId("stress-note")).not.toContainText("...");
  const clipped = await page.getByTestId("stress-note").evaluate((element) => {
    return (
      element.scrollWidth > element.clientWidth + 1 ||
      element.scrollHeight > element.clientHeight + 1
    );
  });
  expect(clipped).toBe(false);
  await expectBarClear(page);
  await page.getByTestId("results-scroll").evaluate((element) => {
    element.scrollTop = 0;
  });
  await expectFullContrast(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-stress-1440x900.png` });
});

test("the tuition preset borrows and stays truthful", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await page.getByTestId("preset-tuition").click();
  const recommendation = page.getByTestId("recommendation");
  await expect(recommendation).toContainText("borrowing", { timeout: 30_000 });
  await expect(recommendation).toHaveAttribute("data-uses-borrowing", "true");
  await expect(page.getByTestId("diagram-target-label")).toHaveText("International tuition");
  await expect(page.getByTestId("diagram-target")).toContainText("$40,000");
  await expect(page.getByTestId("cost-breakdown")).toContainText("Cost of this plan");
  await expect(page.getByTestId("cost-breakdown")).toContainText("Total cost");
  await expect(page.getByTestId("added-costs")).toContainText("Interest");
  await expect(page.getByTestId("added-costs")).toContainText("Forgone yield");
  await expect(page.getByTestId("bill-due")).toHaveText(/^Due [A-Z][a-z]+ \d{1,2}, \d{4}$/);
  await expect(page.getByTestId("yield-note")).toContainText("/365");
  await expect(page.getByTestId("yield-note")).toContainText("starts");
  await expect(page.getByTestId("yield-note")).toContainText("settles");
  await expect(page.getByTestId("cost-breakdown")).not.toContainText("Amount due");
  await expect(page.getByTestId("funding-diagram")).not.toContainText("Amount due");
  const billCents = Number(await page.getByTestId("diagram-target").getAttribute("data-cents"));
  const totalCents = Number(await page.getByTestId("cost-total").getAttribute("data-cents"));
  const addedCents = Number(await page.getByTestId("added-costs").getAttribute("data-cents"));
  expect(totalCents).toBe(billCents + addedCents);
  expect(billCents).toBe(4_000_000);
  await expectFeasibleTruth(page);
  await expectNoOverlap(page);
  await expectFullContrast(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-tuition-1440x900.png` });
  const math = page.getByTestId("loan-calculation");
  await math.locator("summary").click();
  await expect(page.getByTestId("loan-term")).toContainText("6 months");
  await expect(page.getByTestId("loan-term")).toContainText("180 days");
  await expect(page.getByTestId("loan-method")).toContainText("simple interest");
  await expect(page.getByTestId("interest-formula")).toContainText(
    "$37,500 × 7.9% × 180/365 = $1,460.96",
  );
  await expect(page.getByTestId("repayment-note")).toContainText("does not schedule repayment");
  await expect(page.getByTestId("interest-window")).toContainText("do not start on");
  await expect(page.getByTestId("interest-window")).toContainText("no calendar start");
  await expect(page.getByTestId("added-costs")).toContainText("$1,460.96");
  await expect(page.getByTestId("cost-total")).toContainText(/\$41,46[0-9]\.[0-9]{2}/);
  await page.getByTestId("cost-breakdown").evaluate((element) => {
    element.scrollIntoView({ block: "start" });
  });
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-tuition-calculation-1440x900.png` });
  await page.getByTestId("stress-toggle").click();
  await expect(page.getByTestId("stress-impact")).toContainText("does not change", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stress-impact")).toContainText(
    "Investments fell from $180,000 to $135,000.",
  );
  await expect(page.getByTestId("stress-impact")).toContainText("$90,000");
  await expect(page.getByTestId("stress-impact")).toContainText("$67,500");
  await expect(page.getByTestId("stress-impact")).toContainText("$1,460.96");
  await expect(page.getByTestId("recommendation")).toContainText("borrowing");
  await page.getByTestId("loan-calculation").locator("summary").click();
  await expect(page.getByTestId("interest-formula")).toContainText("$1,460.96");
  await expect(page.getByTestId("stress-note")).toHaveText(
    "Investments fell from $180,000 to $135,000.",
  );
  await page.getByTestId("results-scroll").evaluate((element) => {
    element.scrollTop = 0;
  });
  await expectBarClear(page);
  const clipped = await page.getByTestId("stress-note").evaluate((element) => {
    return (
      element.scrollWidth > element.clientWidth + 1 ||
      element.scrollHeight > element.clientHeight + 1
    );
  });
  expect(clipped).toBe(false);
  await expectNoOverlap(page);
  await page.screenshot({ path: `${ARTIFACTS}/custom-tuition-drop-1440x900.png` });
});

test("Reset to defaults clears the saved edit and shows the plan", async ({ page }) => {
  await page.goto("/demo?studio=custom");
  const name = page.getByLabel("Persona name");
  const checking = page.getByLabel("Checking");
  const headline = page.getByRole("heading", { level: 1 });
  await expect(name).toHaveValue("Judge");
  await expect(checking).toHaveValue("8500");
  await expect(headline).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => situationParam(page)).toBeTruthy();
  const preset = await situationParam(page);
  await name.fill("Edited judge");
  await checking.fill("100");
  await expect.poll(() => situationParam(page)).not.toBe(preset);
  await page.reload();
  await expect(name).toHaveValue("Edited judge");
  await expect(checking).toHaveValue("100");
  await expect(headline).toBeVisible({ timeout: 30_000 });
  const edited = await situationParam(page);
  const reset = page.getByRole("button", { name: "Reset to defaults" });
  await expect(reset).toHaveCount(1);
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(name).toHaveValue("Judge");
  await expect(checking).toHaveValue("8500");
  await expect(headline).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("recommendation")).toBeVisible();
  await expect(page.getByTestId("custom-results")).not.toContainText("The engine has not run.");
  await expect.poll(() => situationParam(page)).not.toBe(edited);
  await expect.poll(() => storedPersonaName(page)).toBe("Judge");
  await page.reload();
  await expect(name).toHaveValue("Judge");
  await expect(checking).toHaveValue("8500");
  await expect(headline).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("recommendation")).toBeVisible();
  await expect(page.getByTestId("custom-results")).not.toContainText("The engine has not run.");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: `${ARTIFACTS}/sandbox-reset-1440x900.png` });
});

async function situationParam(page: import("@playwright/test").Page): Promise<string | null> {
  return new URL(page.url()).searchParams.get("situation");
}

async function storedPersonaName(page: import("@playwright/test").Page): Promise<string | null> {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem("liquidity.customSituation");
    if (!raw) return null;
    const padded = raw.replaceAll("-", "+").replaceAll("_", "/");
    const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
    const json = JSON.parse(atob(padded + pad)) as { personaName?: string };
    return json.personaName ?? null;
  });
}

test("adding and removing a holding reruns the plan", async ({ page }) => {
  await page.goto("/demo?studio=custom&persona=judge");
  await expect(page.getByTestId("recommendation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("holding-row")).toHaveCount(3);
  await page.getByTestId("add-holding").click();
  await expect(page.getByTestId("holding-row")).toHaveCount(4);
  await page.getByTestId("remove-holding").first().click();
  await expect(page.getByTestId("holding-row")).toHaveCount(3);
  await expect(page.getByTestId("recommendation")).toContainText(/cash|cover|cannot/i);
});

async function expectFeasibleTruth(page: import("@playwright/test").Page) {
  const diagram = page.getByTestId("funding-diagram");
  await expect(diagram).not.toContainText("No mix covers");
  const recommendation = page.getByTestId("recommendation");
  const label = await recommendation.getAttribute("data-mix-label");
  expect(label).toBeTruthy();
  const why = page.getByTestId("why-not");
  if ((await why.count()) > 0) {
    await expect(why).not.toContainText(label ?? "");
  }
}

async function expectNoOverlap(page: import("@playwright/test").Page) {
  const report = await page.evaluate(() => {
    const inputs = document.querySelector("[data-testid='custom-inputs']");
    const results = document.querySelector("[data-testid='custom-results']");
    if (!(inputs instanceof HTMLElement) || !(results instanceof HTMLElement)) {
      return { ok: false, reason: "missing columns" };
    }
    const left = inputs.getBoundingClientRect();
    const right = results.getBoundingClientRect();
    const root = document.documentElement;
    return {
      ok: left.right <= right.left + 1 && left.width > 360 && right.width > 480,
      left: left.width,
      right: right.width,
      gap: right.left - left.right,
      scroll: root.scrollHeight,
      inner: window.innerHeight,
    };
  });
  expect(report.ok, JSON.stringify(report)).toBe(true);
  expect(report.scroll).toBeLessThanOrEqual((report.inner ?? 900) + 1);
}

async function expectFullContrast(page: import("@playwright/test").Page) {
  const body = page.getByTestId("results-body");
  await expect(body).toBeVisible();
  await expect(body).toHaveCSS("opacity", "1");
}

async function expectBarClear(page: import("@playwright/test").Page) {
  const scroll = page.getByTestId("results-scroll");
  await scroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const report = await page.evaluate(() => {
    const bar = document.querySelector("[data-testid='results-bar']");
    const scroller = document.querySelector("[data-testid='results-scroll']");
    const items = [...document.querySelectorAll("[data-testid='why-not'] li")];
    const last = items.at(-1);
    if (!(bar instanceof HTMLElement) || !(scroller instanceof HTMLElement)) {
      return { ok: false, reason: "missing bar" };
    }
    const barBox = bar.getBoundingClientRect();
    const pad = Number.parseFloat(getComputedStyle(scroller).paddingBottom);
    const lastBox = last instanceof HTMLElement ? last.getBoundingClientRect() : null;
    const overlaps = lastBox
      ? lastBox.bottom > barBox.top + 1 && lastBox.top < barBox.bottom - 1
      : false;
    return {
      ok:
        !overlaps &&
        Math.abs(pad - barBox.height) <= 1 &&
        (lastBox ? lastBox.bottom <= barBox.top + 1 : true),
      pad,
      bar: barBox.height,
      lastBottom: lastBox?.bottom ?? null,
      barTop: barBox.top,
    };
  });
  expect(report.ok, JSON.stringify(report)).toBe(true);
}
