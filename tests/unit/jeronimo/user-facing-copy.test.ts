/**
 * User-facing Jeronimo copy. A Wholesale or party-supplies string fails this file.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { explainChoice, visibleCopy } from "@/components/jeronimo/explain/model";
import { problemHeadline, SITUATION } from "@/components/jeronimo/state/model";
import { jeronimoNvdaPolicy, jeronimoPersona, jeronimoPurchase } from "@/lib/demo/jeronimo/fixture";
import { analyzeFunding } from "@/lib/finance";
import type { ScenarioSnapshot } from "@/lib/finance";

const ROOTS = [
  "components/jeronimo",
  "components/how-built",
  "components/landing",
  "components/demo",
  "app/demo",
  "lib/demo/jeronimo",
];

/**
 * Lists source files under the demo surfaces.
 *
 * @param dir - Directory relative to the repo root.
 * @returns TypeScript and TSX paths. Skips nothing inside those trees.
 * Side effects: reads the filesystem.
 */
function sourceFiles(dir: string): string[] {
  const full = join(process.cwd(), dir);
  const found: string[] = [];
  for (const name of readdirSync(full)) {
    const path = join(full, name);
    if (statSync(path).isDirectory()) {
      found.push(...sourceFiles(join(dir, name)));
      continue;
    }
    if (name.endsWith(".ts") || name.endsWith(".tsx")) found.push(join(dir, name));
  }
  return found;
}

function snapshot(): ScenarioSnapshot {
  return {
    snapshotVersion: 1,
    asOfDate: jeronimoPersona.asOfDate,
    horizonDays: 60,
    previewHorizonDays: 60,
    accounts: jeronimoPersona.accounts,
    obligations: jeronimoPersona.obligations,
    inflows: jeronimoPersona.inflows,
    transactions: jeronimoPersona.transactions,
    holdings: jeronimoPersona.holdings,
    assetPolicies: [jeronimoNvdaPolicy],
    properties: jeronimoPersona.properties,
    hypotheticalFacilities: jeronimoPersona.hypotheticalFacilities,
  };
}

describe("user-facing dinner copy", () => {
  it("fails when Wholesale or party supplies appears in demo copy", () => {
    const hits: string[] = [];
    for (const file of ROOTS.flatMap((dir) => sourceFiles(dir))) {
      const text = readFileSync(join(process.cwd(), file), "utf8");
      if (/\bWholesale\b/.test(text) || /party supplies/i.test(text)) hits.push(file);
    }
    expect(hits).toEqual([]);
  });

  it("names the restaurant and the group dinner in the strings the screen reads", () => {
    const analysis = analyzeFunding(
      snapshot(),
      jeronimoPersona.policy,
      jeronimoPurchase,
      {},
      "card",
      "jeronimo-card",
    ).analysis;
    const copy = [
      jeronimoPurchase.merchant,
      jeronimoPurchase.title,
      jeronimoPersona.scenarioLabel,
      jeronimoPersona.summary,
      problemHeadline(SITUATION.portfolioCents, SITUATION.purchaseCents),
      visibleCopy(explainChoice(analysis)),
    ].join("\n");
    expect(copy).toContain("BJ's Restaurant & Brewhouse");
    expect(copy).toContain("Group dinner for about 10");
    expect(copy).toContain("group dinner");
    expect(copy).not.toMatch(/Wholesale/);
    expect(copy).not.toMatch(/party supplies/i);
    expect(problemHeadline(SITUATION.portfolioCents, SITUATION.purchaseCents)).not.toMatch(
      /\bparty\b/i,
    );
  });
});
