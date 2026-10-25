/**
 * @vitest-environment jsdom
 *
 * The homepage names the judge sandbox, and the tab icon is the text SVG.
 * Next links `app/icon.svg`. It must not also point metadata at `/favicon.ico`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import HomePage from "@/app/page";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("homepage sandbox link", () => {
  let root: Root | undefined;

  afterEach(() => {
    root?.unmount();
    document.body.replaceChildren();
  });

  it("keeps the two cards and links the judge sandbox", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<HomePage />);
    });

    const text = container.textContent ?? "";
    expect(text).not.toMatch(/two deep scenarios/i);
    expect(text).toContain("Try it");
    expect(text).toContain("The dinner");
    expect(text).toContain("Tuition payment");

    const link = container.querySelector("[data-testid=judge-sandbox-link]");
    expect(link?.textContent).toBe("Or test your own numbers in the judge sandbox");
    expect(link?.getAttribute("href")).toBe("/demo?studio=custom");
  });
});

describe("tab icon", () => {
  it("is a text SVG and no metadata file points at favicon.ico", () => {
    const svg = readFileSync(path.join(ROOT, "app/icon.svg"), "utf8");
    expect(svg.trimStart().startsWith("<svg")).toBe(true);
    expect(svg).toContain('d="M4 14.5 10 4.5 16 14.5"');
    expect(svg).not.toMatch(/favicon\.ico/);
    expect(statSync(path.join(ROOT, "app/icon.svg")).isFile()).toBe(true);

    const hits = sourceHits(path.join(ROOT, "app")).concat(
      sourceHits(path.join(ROOT, "components")),
    );
    expect(hits.filter((file) => file.endsWith("favicon.ico"))).toEqual([]);
    expect(hits.filter((file) => readFileSync(file, "utf8").includes("favicon.ico"))).toEqual([]);
  });
});

function sourceHits(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceHits(full));
      continue;
    }
    found.push(full);
  }
  return found;
}
