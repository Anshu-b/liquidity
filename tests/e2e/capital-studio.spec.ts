/**
 * Jordan's Capital Studio at laptop size. No provider is contacted.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { usdWhole } from "@/components/capital-studio/money";
import { personaSeedSchema } from "@/lib/demo/schema";
import { saleMarkCents } from "../unit/support";

const jordan = personaSeedSchema.parse(
  JSON.parse(readFileSync(new URL("../../data/demo/jordan.json", import.meta.url), "utf8")),
);

/** The Next.js dev indicator is not part of the demo. */
async function hideDevIndicator(page: Page): Promise<void> {
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
}

/** Visible studio copy. Attributes such as `data-symbol` are not included. */
async function expectNoRawCodes(page: Page): Promise<void> {
  const text = await page.getByTestId("capital-studio").innerText();
  expect(text).not.toMatch(/SCN-/);
}

/** Each option names its cost. The line chip is today's balance, not the proposal. */
async function expectCostLabelsAndLineBalance(page: Page): Promise<void> {
  const radios = page.getByRole("radio");
  await expect(radios).toHaveCount(3);
  for (const radio of await radios.all()) {
    await expect(radio).toHaveAccessibleName(/Estimated cost/);
    const cost = radio.getByTestId("strategy-cost");
    await expect(cost).toContainText("Estimated cost");
    await expect(cost).toContainText(/\$[\d,]+\.\d{2}/);
  }
  const chip = page.locator("[data-snapshot]").filter({ hasText: "Securities line" });
  await expect(chip).toContainText(/\$[\d,]+ available/);
  await expect(chip).toContainText(/\$[\d,]+ drawn today/);
  await expect(chip).not.toContainText(/not drawn/i);
  await expect(chip).not.toContainText(".00");
}

/** The checked card's title is the diagram's source labels. */
async function expectRecommendedTitleMatchesLegs(page: Page): Promise<void> {
  const title = (
    await page
      .locator("[role='radio'][aria-checked='true'] [data-testid='strategy-title']")
      .innerText()
  ).trim();
  const labels = (
    await page.locator("[data-flowing='true'] [data-testid='source-label']").allInnerTexts()
  ).map((label) => label.trim());
  expect(labels.length).toBeGreaterThan(0);
  if (labels.length === 1) expect(title).toBe(labels[0]);
  else for (const label of labels) expect(title).toContain(label);
  expect(title).not.toMatch(/\bCash\b/);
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
  await expect(page.getByTestId("goal-amount")).toHaveText("$40,000");
  await expect(page.getByText("Proposed funding").first()).toBeVisible();
  await expect(page.getByText("Fictional demo").first()).toBeVisible();
  await expectNoRawCodes(page);
  await expectRecommendedTitleMatchesLegs(page);
  await expect(page.getByTestId("source-context")).toHaveText("Borrowed at 9.5% · room $60,000");
  const saleCard = page.locator("[data-spec='cash-and-tax-lot-sale']");
  await expect(saleCard).toContainText("$2,112.00");
  await expect(saleCard.getByTestId("strategy-explanation")).toContainText(
    "Short-term capital gains tax on selling $40,000 of Tech stock, lot B (stock).",
  );
  const blendCard = page.locator("[data-spec='hybrid-cash-sale-line']");
  await expect(blendCard).toContainText("$1,992.99");
  await expect(blendCard.getByTestId("strategy-explanation")).toContainText(
    "Borrows $20,000 and sells $20,000 of Tech stock, lot B (stock). Interest $936.99. Tax $1,056.00.",
  );
  await expect(page.getByTestId("approval-note")).toContainText("needs approval");

  await saleCard.click();
  await expect(page.getByTestId("funding-diagram")).toContainText("$40,000");
  await expect(page.getByTestId("funding-diagram")).not.toContainText("$40,000.00");
  await expect(page.locator("[data-flowing='true']")).toContainText("Tech stock, lot B (stock)");
  await expect(page.locator("[data-source='jordan-sbloc'][data-flowing='true']")).toHaveCount(0);
  await expect(page.locator("[data-source='jordan-lot-btc']")).toContainText("not used");
  await expect(saleCard.locator("[data-testid='strategy-title']")).toHaveText(
    "Tech stock, lot B (stock)",
  );
  await expect(saleCard).toHaveAttribute("aria-checked", "true");
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-alternative.png",
  });

  await page.locator("[data-testid='source-node'][data-flowing='true']").click();
  await expect(page.getByRole("dialog")).toContainText("Proposed, not executed");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId("reset-studio").click();
  await expect(page.locator("[data-spec='existing-line']")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("funding-diagram")).toContainText("Securities line");
  await expectRecommendedTitleMatchesLegs(page);

  await page.getByTestId("constraint-no-borrow").click();
  await expect(page.getByTestId("constraint-no-borrow")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-spec='cash-and-tax-lot-sale']")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator("[data-spec='cash-and-tax-lot-sale']")).toContainText("$2,112.00");
  await expect(page.locator("[data-spec='existing-line']")).toHaveCount(0);
  await expect(page.locator("[data-source='jordan-sbloc'][data-flowing='true']")).toHaveCount(0);
  await expect(page.locator("[data-source='jordan-sbloc']")).toContainText("borrowing is off");
  await expect(page.locator("[data-flowing='true']")).toContainText("Tech stock, lot B (stock)");
  await expect(page.getByTestId("studio-narrative")).toContainText("Borrowing is off");
  await expect(page.getByTestId("studio-narrative")).toContainText("$2,112.00");
  await expect(page.getByTestId("approval-note")).toContainText("needs approval");
  await expectNoRawCodes(page);
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-no-borrow.png",
  });
});

const STUDIO_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1512, height: 982 },
] as const;

/** Scroll, type size, header collisions, and whether each flow meets its cards. */
async function studioLayout(page: Page) {
  return page.evaluate(() => {
    function intersects(a: DOMRect, b: DOMRect): boolean {
      return (
        a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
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
    const chips = [
      ...document.querySelectorAll<HTMLElement>("[data-snapshot], [data-testid='safe-to-spend']"),
    ];
    for (let i = 0; i < chips.length; i += 1) {
      for (let j = i + 1; j < chips.length; j += 1) {
        const left = chips[i];
        const right = chips[j];
        if (!left || !right) continue;
        if (intersects(left.getBoundingClientRect(), right.getBoundingClientRect())) {
          overlaps.push(
            `${left.textContent?.slice(0, 32) ?? ""} | ${right.textContent?.slice(0, 32) ?? ""}`,
          );
        }
      }
    }
    const mode = document.querySelector("[data-testid='demo-mode-switch']");
    const studioHeader = document.querySelector("[data-testid='studio-header']");
    if (!(mode instanceof HTMLElement) || !(studioHeader instanceof HTMLElement)) {
      overlaps.push("mode switch missing from the header");
    } else if (!studioHeader.contains(mode)) {
      overlaps.push("mode switch is outside the header");
    } else {
      const modeBox = mode.getBoundingClientRect();
      const blocked = [
        ...document.querySelectorAll<HTMLElement>(
          "[data-testid='strategy-option'], [data-testid='stress-banner'], [data-testid='stress-toggle'], [data-testid='source-node'], [data-testid='goal-node'], [data-snapshot], [data-testid='safe-to-spend'], [data-testid='protect-holding']",
        ),
      ];
      for (const node of blocked) {
        if (intersects(modeBox, node.getBoundingClientRect())) {
          overlaps.push(
            `mode switch | ${(node.textContent ?? "").replace(/\s+/g, " ").slice(0, 48)}`,
          );
        }
      }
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
      const card = document.querySelector(`[data-testid='source-node'][data-source="${sourceId}"]`);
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
}

test("header text stays apart and each flow meets its card and the goal", async ({ page }) => {
  test.setTimeout(120_000);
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
      "Home equity $400,000 · not used",
    );
    await expect(page.getByTestId("heloc-excluded")).not.toContainText("Not an existing facility");
    await expect(page.getByTestId("safe-to-spend")).toContainText("Cash above reserves:");
    await expect(page.getByTestId("safe-to-spend")).toContainText("$0");
    await expect(page.getByTestId("safe-to-spend")).not.toContainText(".00");
    await expectNoRawCodes(page);
    await expect(page.locator("[data-snapshot='jordan-brokerage']")).toContainText("two purchases");
    await expect(page.locator("[data-snapshot='jordan-crypto']")).toContainText("sample prices");

    const report = await studioLayout(page);
    expect(report.overlaps, JSON.stringify(viewport)).toEqual([]);
    expect(report.clipped, JSON.stringify(viewport)).toBe(false);
    expect(report.tiny, JSON.stringify(viewport)).toBe(false);
    expect(report.gaps, JSON.stringify(viewport)).toEqual([]);
    expect(report.paths).toBeGreaterThan(0);

    await page.getByTestId("stress-toggle").click();
    await expect(page.getByTestId("stress-toggle")).toHaveText("Clear 25% drop");
    await expect(page.locator("[data-snapshot='jordan-brokerage']")).toContainText("was $145,000");
    await expect(page.locator("[data-snapshot='jordan-crypto']")).toContainText("was $18,000");
    await expect(page.locator("[data-snapshot='jordan-sbloc']")).toContainText("$54,375 available");
    const stressed = await studioLayout(page);
    expect(stressed.overlaps, `stressed ${JSON.stringify(viewport)}`).toEqual([]);
    expect(stressed.clipped, `stressed ${JSON.stringify(viewport)}`).toBe(false);
    expect(stressed.tiny, `stressed ${JSON.stringify(viewport)}`).toBe(false);
    expect(stressed.gaps, `stressed ${JSON.stringify(viewport)}`).toEqual([]);
    expect(stressed.paths).toBeGreaterThan(0);

    await page.getByTestId("stress-toggle").click();
    await expect(page.getByTestId("stress-toggle")).toHaveText("Simulate 25% market drop");
    await expect(page.locator("[data-snapshot='jordan-brokerage']")).toContainText("two purchases");
    await expect(page.locator("[data-snapshot='jordan-crypto']")).toContainText("sample prices");
    await expect(page.locator("[data-snapshot='jordan-sbloc']")).toContainText("$60,000 available");
    await expect(page.locator("[data-snapshot='jordan-brokerage']")).not.toContainText("was $");
    await expect(page.locator("[data-snapshot='jordan-crypto']")).not.toContainText("was $");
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
  await expect(page.getByTestId("protect-message")).toContainText("Tech stock, lot B (stock)");
  await expect(page.locator("[data-symbol='SCN-B']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-spec='existing-line']")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-spec='cash-and-tax-lot-sale']")).toContainText("$4,840.00");
  await expect(
    page.locator("[data-spec='cash-and-tax-lot-sale'] [data-testid='strategy-title']"),
  ).toHaveText("Index fund, lot A (stock)");
  await expect(page.locator("[data-source='jordan-lot-b'][data-flowing='true']")).toHaveCount(0);
  await expect(page.locator("[data-source='jordan-lot-b']")).toContainText("protected");
  await expectNoRawCodes(page);

  await page.getByTestId("reset-studio").click();
  await expect(page.getByText("$1,873.97").first()).toBeVisible();
  await page.locator("[data-spec='cash-and-tax-lot-sale']").click();
  await page.locator("[data-symbol='SCN-A']").click();
  await expect(page.getByTestId("protect-message")).toContainText("not in the recommended mix");
  await expect(page.getByTestId("protect-message")).toContainText("Index fund, lot A (stock)");
  await expect(page.getByTestId("protect-message")).toContainText("picture stays the same");
  await expect(page.getByTestId("funding-diagram")).toContainText("$40,000");
  await expect(
    page.getByTestId("source-node").filter({ hasText: "Tech stock, lot B (stock)" }),
  ).toBeVisible();
  await expect(page.getByTestId("locked-out")).toHaveCount(0);
  await expectNoRawCodes(page);
});

test("one click applies the 25% drop and shows before and after marks", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?studio=ishayu");
  await expect(page.getByText("$1,873.97").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Jordan")).toHaveCount(0);
  await expect(page.getByText(/\bAlex\b/)).toHaveCount(0);
  await expect(page.getByText(/\bWholesale\b/)).toHaveCount(0);
  await expect(page.getByText(/party supplies/i)).toHaveCount(0);
  await expect(page.getByTestId("goal-amount")).toHaveText("$40,000");
  await expect(page.getByTestId("source-context")).toHaveText("Borrowed at 9.5% · room $60,000");
  await expectNoRawCodes(page);
  await expectRecommendedTitleMatchesLegs(page);
  const calmStocks = usdWhole(saleMarkCents(jordan, "sell_security", false));
  const calmCrypto = usdWhole(saleMarkCents(jordan, "sell_crypto", false));
  const stocks = page.locator("[data-snapshot='jordan-brokerage']");
  const crypto = page.locator("[data-snapshot='jordan-crypto']");
  await expect(stocks).toContainText(`${calmStocks}`);
  await expect(stocks).toContainText("two purchases");
  await expect(crypto).toContainText(`${calmCrypto}`);
  await expect(crypto).toContainText("sample prices");
  await expect(page.locator("[data-spec='existing-line']")).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByTestId("source-node").filter({ hasText: "Securities line" }),
  ).toBeVisible();
  await expectCostLabelsAndLineBalance(page);
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-default.png",
  });

  const toggle = page.getByTestId("stress-toggle");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveText("Clear 25% drop");
  await expect(page.getByTestId("stress-banner")).toContainText(
    "Borrowing room $60,000 before, $54,375 after.",
  );
  await expect(page.getByTestId("stress-banner")).not.toContainText("Reranked");
  await expect(page.getByTestId("stress-banner")).not.toContainText("→");
  const narrative = page.getByTestId("studio-narrative");
  await expect(narrative).toContainText("Tech stock, lot B (stock)");
  await expect(narrative).toContainText("$56,250");
  await expect(narrative).toContainText("$57,000");
  await expect(narrative).toContainText("selling $40,000");
  await expect(narrative).toContainText("no capital-gains tax");
  await expect(narrative).toContainText("$0.00");
  await expect(narrative).toContainText("$1,873.97");
  await expect(narrative).toContainText(
    "Protect Tech stock, lot B (stock) to keep it, and the loan comes back.",
  );
  await expect(narrative).not.toContainText("after Borrowing");
  await expect(page.locator("[data-spec='hybrid-cash-sale-line']")).toContainText("$936.99");
  await expect(
    page.locator("[data-spec='hybrid-cash-sale-line'] [data-testid='strategy-explanation']"),
  ).toContainText("Interest $936.99");
  await expect(
    page.locator("[data-spec='hybrid-cash-sale-line'] [data-testid='strategy-explanation']"),
  ).toContainText("Tax $0.00");
  await expect(page.getByTestId("approval-note")).toContainText("needs approval");
  const line = page.locator("[data-snapshot='jordan-sbloc']");
  await expect(line).toContainText("$54,375 available");
  await expect(line).toContainText("was $60,000");
  await expect(line).not.toContainText("$60,000 available");
  await expect(page.getByTestId("funding-diagram")).toHaveAttribute("data-funded", "true");
  await expectRecommendedTitleMatchesLegs(page);
  const stressedStocks = usdWhole(saleMarkCents(jordan, "sell_security", true));
  const stressedCrypto = usdWhole(saleMarkCents(jordan, "sell_crypto", true));
  await expect(stocks).toContainText(`${stressedStocks} · was ${calmStocks}`);
  await expect(crypto).toContainText(`${stressedCrypto} · was ${calmCrypto}`);
  await expect(stocks).not.toContainText(".00");
  await expect(crypto).not.toContainText(".00");
  await expectNoRawCodes(page);
  await expectRecommendedTitleMatchesLegs(page);
  await expectCostLabelsAndLineBalance(page);
  await expect
    .poll(async () =>
      toggle.evaluate((element) => {
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, color: style.color };
      }),
    )
    .toEqual({ background: "rgb(17, 45, 42)", color: "rgb(246, 247, 242)" });
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-stress.png",
  });
  await page.locator("[data-symbol='SCN-B']").click();
  await expect(page.getByTestId("protect-message")).toContainText("$1,873.97");
  await expect(page.getByTestId("protect-message")).toContainText("Tech stock, lot B (stock)");
  await expect(page.locator("[data-spec='existing-line']")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-source='jordan-sbloc'][data-flowing='true']")).toBeVisible();
  await expectCostLabelsAndLineBalance(page);
  await expect(page.locator("[data-source='jordan-lot-b'][data-flowing='true']")).toHaveCount(0);
  await expect(page.locator("[data-source='jordan-lot-b']")).toContainText("protected");
  await expect(page.getByTestId("studio-narrative")).toContainText("goes back");
  await expect(page.getByTestId("studio-narrative")).toContainText("$1,873.97");
  await expect(page.getByTestId("approval-note")).toContainText("needs approval");
  await expectNoRawCodes(page);
  await hideDevIndicator(page);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/ishayu-tuition-stress-protect.png",
  });
  await expectRecommendedTitleMatchesLegs(page);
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
  await expect(stocks).toContainText(`${stressedStocks} · was ${calmStocks}`);
  await toggle.click();
  await expect(toggle).toHaveText("Simulate 25% market drop");
  await expect(stocks).toContainText(`${calmStocks} · two purchases`);
  await expect(crypto).toContainText(`${calmCrypto} · sample prices`);
  await expect(stocks).not.toContainText("was $");
  await expect(crypto).not.toContainText("was $");
  await expect(line).toContainText("$60,000 available");
  await expect(line).not.toContainText("$54,375");
  const restored = await studioLayout(page);
  expect(restored.clipped).toBe(false);
  expect(restored.overlaps).toEqual([]);
  expect(restored.tiny).toBe(false);
});
