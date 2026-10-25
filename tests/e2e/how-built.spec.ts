/**
 * `/how-built` at a judge's laptop: the essay renders, logos load, text does not
 * collide, and products we did not wire are absent.
 */
import { expect, test } from "@playwright/test";

const UNUSED = ["CRS", "Auth0", "FHFA", "Hyphenate", "Visa", "Microsoft", "Vercel"] as const;

const REMOVED_HEADINGS = ["What runs today", "Source legend", "Boundaries"] as const;

test("renders the architecture and the products we used", async ({ page }) => {
  await page.addInitScript(() => {
    const hideDevIndicator = () => {
      document.querySelectorAll("nextjs-portal").forEach((node) => node.remove());
    };
    new MutationObserver(hideDevIndicator).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    hideDevIndicator();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/how-built");
  await expect(
    page.getByRole("heading", { level: 1, name: "One function prices the plan." }),
  ).toBeVisible();
  await expect(page.getByTestId("architecture-diagram")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What we used" })).toBeVisible();

  const used = page.locator("#used");
  for (const name of ["Claude", "CREAO", "Convex", "Capital One Nessie", "Alpaca", "Figma"]) {
    await expect(used.getByRole("heading", { name, exact: true })).toBeVisible();
  }

  const logos = page.locator("img[data-sponsor-logo]");
  await expect(logos).toHaveCount(6);
  for (const logo of await logos.all()) {
    await expect(logo).toBeVisible();
    const loaded = await logo.evaluate((img: HTMLImageElement) => {
      return img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
    });
    expect(loaded).toBe(true);
    const alt = await logo.getAttribute("alt");
    expect(alt && alt.length > 0).toBe(true);
  }

  const text = await page.locator("body").innerText();
  expect(text).toContain("Ishayu");
  expect(text).toContain("Your situation");
  expect(text).toContain("BJ's Restaurant & Brewhouse");
  expect(text).not.toMatch(/Jordan/i);
  expect(text).toContain("This commit does not include it.");
  for (const name of UNUSED) {
    expect(text).not.toMatch(new RegExp(`\\b${name}\\b`, "i"));
  }
  for (const heading of REMOVED_HEADINGS) {
    expect(text).not.toContain(heading);
  }

  const overlaps = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll("[data-check-overlap]")];
    const boxes = nodes
      .map((node) => ({
        text: (node.textContent ?? "").trim().slice(0, 80),
        rect: node.getBoundingClientRect(),
      }))
      .filter((box) => box.rect.width > 0 && box.rect.height > 0);
    const hits: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (!a || !b) continue;
        const aContainsB =
          a.rect.left <= b.rect.left &&
          a.rect.top <= b.rect.top &&
          a.rect.right >= b.rect.right &&
          a.rect.bottom >= b.rect.bottom;
        const bContainsA =
          b.rect.left <= a.rect.left &&
          b.rect.top <= a.rect.top &&
          b.rect.right >= a.rect.right &&
          b.rect.bottom >= a.rect.bottom;
        if (aContainsB || bContainsA) continue;
        const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (width > 2 && height > 2) {
          hits.push(`${a.text} ∩ ${b.text} (${Math.round(width)}×${Math.round(height)})`);
        }
      }
    }
    return {
      hits,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });

  expect(overlaps.scrollWidth).toBeLessThanOrEqual(overlaps.clientWidth + 1);
  expect(overlaps.hits).toEqual([]);

  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/how-built-1440x900.png",
    fullPage: false,
  });
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/how-built-1440-full.png",
    fullPage: true,
  });
  await page.locator("#used").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/how-built-1440-sponsors.png",
    fullPage: false,
  });
});
