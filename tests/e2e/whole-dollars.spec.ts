/**
 * Whole-dollar balances on the homepage and the Jeronimo Explain stage.
 * Modeled costs may still show cents (`$0.05`, `$211.50`). Capital Studio is not opened.
 */
import { expect, test } from "@playwright/test";

const TRAILING_WHOLE = /\$[\d,]+\.00\b/;

test("homepage balances have no trailing .00 and the statement sits inside its card", async ({
  page,
}) => {
  for (const width of [1280, 1440, 1512]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const text = await page.locator("body").innerText();
    expect(text, `width ${width}`).not.toMatch(TRAILING_WHOLE);
    expect(text).toMatch(/\$[\d,]+(?:\.\d{2})? invested/);
    expect(text).toMatch(/group dinner \$[\d,]+(?:\.\d{2})?/);
    expect(text).toMatch(/\$[\d,]+(?:\.\d{2})? tuition/);
    expect(text).toContain("Checking");
    expect(text).toContain("Card statement");

    const fit = await page.getByTestId("hero-statement-amount").evaluate((node) => {
      const card = node.closest("[data-testid=hero-statement-card]");
      if (!(card instanceof HTMLElement)) return null;
      const amountBox = node.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      return {
        inside:
          amountBox.left >= cardBox.left + 8 &&
          amountBox.right <= cardBox.right - 8 &&
          amountBox.top >= cardBox.top &&
          amountBox.bottom <= cardBox.bottom,
        fontSize: getComputedStyle(node).fontSize,
      };
    });
    expect(fit?.inside, `statement fit at ${width}`).toBe(true);
    expect(fit?.fontSize).toBe("30px");
  }

  const shot = process.env.HERO_SCREENSHOT;
  if (shot) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.screenshot({ path: shot, fullPage: false });
  }
});

test("explain balances and the reserve omit trailing .00", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByTestId("find-plan").click();
  await expect(page.getByTestId("capital-flow")).toBeVisible();
  await page.getByTestId("stage-explain").click();
  await expect(page.getByTestId("explain-kicker")).toBeVisible();

  const text = await page.getByTestId("explain-stage").innerText();
  expect(text).not.toMatch(/\$[\d,]+\.00\s+short/);
  expect(text).not.toMatch(/\$[\d,]+\.00\s+checking reserve/);
  expect(text).toMatch(/Leaves you \$[\d,]+(?:\.\d{2})? short of your safety cushion/);
  expect(text).toMatch(/Checked the \$[\d,]+(?:\.\d{2})? checking reserve/);
  expect(text).toMatch(/\$\d[\d,]*\.\d{2}/);

  const above = await page.evaluate(() => {
    const stage = document.querySelector("[data-testid=explain-stage]");
    const block = document.querySelector("[data-testid=how-we-chose] > div");
    if (!(stage instanceof HTMLElement) || !(block instanceof HTMLElement)) return 99;
    return block.getBoundingClientRect().top - stage.getBoundingClientRect().top;
  });
  expect(above).toBeLessThan(16);

  const shot = process.env.EXPLAIN_SCREENSHOT;
  if (shot) await page.screenshot({ path: shot, fullPage: false });
});
