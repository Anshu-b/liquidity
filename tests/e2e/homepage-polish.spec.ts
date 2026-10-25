/**
 * Homepage eyebrow, judge-sandbox link, and the SVG tab icon.
 * The document must not point a browser at `/favicon.ico`.
 */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("sandbox line and icon link at 1440x900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });

  const section = page.getByTestId("scenario-cards");
  await expect(section).toBeVisible();
  await expect(section).not.toContainText(/two deep scenarios/i);
  const sandbox = page.getByTestId("judge-sandbox-link");
  await expect(sandbox).toHaveText("Or test your own numbers in the judge sandbox");
  await expect(sandbox).toHaveAttribute("href", "/demo?studio=custom");

  const icons = await page.locator('head link[rel="icon"]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      href: node.getAttribute("href"),
      type: node.getAttribute("type"),
      outerHTML: node.outerHTML,
    })),
  );
  expect(icons.length).toBeGreaterThan(0);
  expect(icons.some((icon) => icon.href?.includes("favicon.ico"))).toBe(false);
  expect(icons.some((icon) => icon.type === "image/svg+xml" && icon.href?.includes("/icon"))).toBe(
    true,
  );

  const overlap = await page.evaluate(() => {
    const link = document.querySelector("[data-testid=judge-sandbox-link]");
    const cards = document.querySelector("[data-testid=scenario-cards]");
    if (!(link instanceof HTMLElement) || !(cards instanceof HTMLElement)) return ["missing"];
    const linkBox = link.getBoundingClientRect();
    const hits: string[] = [];
    for (const node of cards.querySelectorAll("article, h2, h3")) {
      if (!(node instanceof HTMLElement)) continue;
      const box = node.getBoundingClientRect();
      const x = Math.min(linkBox.right, box.right) - Math.max(linkBox.left, box.left);
      const y = Math.min(linkBox.bottom, box.bottom) - Math.max(linkBox.top, box.top);
      if (x > 0 && y > 0) hits.push(node.textContent?.trim().slice(0, 40) ?? "card");
    }
    return hits;
  });
  expect(overlap).toEqual([]);

  await page.evaluate(() => {
    const target = document.querySelector("[data-testid=scenario-cards]");
    const header = document.querySelector("header");
    if (!(target instanceof HTMLElement)) return;
    const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 0;
    const top = target.getBoundingClientRect().top + window.scrollY - headerHeight - 24;
    window.scrollTo(0, Math.max(0, top));
  });
  mkdirSync("/opt/cursor/artifacts/screenshots", { recursive: true });
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/homepage-scenarios-1440x900.png",
    fullPage: false,
  });

  const iconHref = icons.find((icon) => icon.type === "image/svg+xml")?.href ?? "";
  const iconUrl = new URL(iconHref, page.url()).toString();
  const iconBody = await page.request.get(iconUrl);
  expect(iconBody.ok()).toBe(true);
  expect(iconBody.headers()["content-type"] ?? "").toContain("image/svg+xml");
  const markup = (await iconBody.text()).trim();
  expect(markup.startsWith("<svg")).toBe(true);

  await page.setContent(`<!doctype html>
    <html><head><title>Liquidity</title>${icons.map((icon) => icon.outerHTML).join("")}</head>
    <body style="margin:0;background:#f6f7f2;color:#112d2a;font:16px ui-sans-serif,sans-serif">
      <div style="display:flex;align-items:center;gap:24px;padding:48px">
        <img alt="Liquidity tab icon" src="${iconUrl}" width="64" height="64" />
        <pre style="margin:0;white-space:pre-wrap">${icons.map((icon) => icon.outerHTML).join("\n")}</pre>
      </div>
    </body></html>`);
  await page.screenshot({
    path: "/opt/cursor/artifacts/screenshots/tab-icon-link-1440x900.png",
    fullPage: false,
  });
});
