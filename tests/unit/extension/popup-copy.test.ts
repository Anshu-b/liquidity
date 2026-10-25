/**
 * Judges read the popup. The retired demo names must not appear in its copy.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { personaName } from "../../../extension/src/popup/model";

const popupDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../extension/src/popup",
);

const retiredName = /\bAlex\b|\bJordan\b/;

describe("popup copy", () => {
  it("fails if any popup text contains Alex or Jordan", () => {
    const files = readdirSync(popupDir).filter((name) => /\.(ts|tsx|css|html)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const source = readFileSync(path.join(popupDir, name), "utf8");
      const copy = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
      expect(copy, name).not.toMatch(retiredName);
    }

    for (const id of [
      "alex",
      "jordan",
      "jeronimo",
      "ishayu",
      "custom",
      "judge",
      "Alex",
      "JORDAN",
    ]) {
      expect(`Paired to ${personaName(id)}`).not.toMatch(retiredName);
    }
    expect(personaName("alex", "Alex's books")).toBe("Jeronimo's sample workspace");
    expect(personaName("jordan", "Jordan")).toBe("Ishayu");
    expect(personaName("custom")).toBe("Your situation");
  });
});
