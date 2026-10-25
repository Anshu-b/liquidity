/**
 * The committed extension archive is produced by scripts/build-extension-zip.mjs.
 * Packing does not call a zip program, and the same inputs return the same bytes.
 */
import { inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deterministicZip } from "../../../scripts/build-extension-zip.mjs";

const zipPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../extension/dist/liquidity-extension.zip",
);

function packed(entries: { name: string; data: Uint8Array }[]): Buffer {
  return deterministicZip(entries);
}

describe("deterministic extension zip", () => {
  it("returns the same bytes when the entry order changes", () => {
    const first = packed([
      { name: "popup.js", data: Buffer.from("popup") },
      { name: "icons/16.png", data: Buffer.from([1, 2, 3]) },
      { name: "manifest.json", data: Buffer.from("{}") },
    ]);
    const second = packed([
      { name: "icons/16.png", data: Buffer.from([1, 2, 3]) },
      { name: "manifest.json", data: Buffer.from("{}") },
      { name: "popup.js", data: Buffer.from("popup") },
    ]);
    expect(first.equals(second)).toBe(true);
    expect(first.readUInt16LE(10)).toBe(0);
    expect(first.readUInt16LE(12)).toBe(33);
  });

  it("stores an empty file and rejects a path that leaves the archive", () => {
    const zip = packed([{ name: "empty.txt", data: Buffer.alloc(0) }]);
    expect(zip.readUInt16LE(8)).toBe(0);
    expect(() => packed([{ name: "../secret.txt", data: Buffer.from("x") }])).toThrow(/relative/);
    expect(() => packed([{ name: "icons\\16.png", data: Buffer.from("x") }])).toThrow(/relative/);
    expect(() =>
      packed([
        { name: "a.txt", data: Buffer.from("1") },
        { name: "a.txt", data: Buffer.from("2") },
      ]),
    ).toThrow(/duplicate/);
  });

  it("matches the committed archive when those files are packed again", () => {
    const committed = readFileSync(zipPath);
    const entries = unzip(committed);
    const names = entries.map((entry) => entry.name);
    expect(names).toContain("manifest.json");
    expect(names).toContain("popup.js");
    expect(names).toContain("popup.html");
    expect(names).toContain("icons/128.png");
    expect(names.some((name) => name === "liquidity-extension.zip" || name.includes(".."))).toBe(
      false,
    );
    expect(names).toEqual([...names].sort());
    const rebuilt = packed(entries);
    expect(rebuilt.equals(committed)).toBe(true);
  });
});

function unzip(zip: Buffer): { name: string; data: Buffer }[] {
  const endOffset = zip.length - 22;
  expect(zip.readUInt32LE(endOffset)).toBe(0x06054b50);
  const count = zip.readUInt16LE(endOffset + 8);
  let cursor = zip.readUInt32LE(endOffset + 16);
  const entries: { name: string; data: Buffer }[] = [];
  for (let index = 0; index < count; index += 1) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    expect(zip.readUInt16LE(cursor + 12)).toBe(0);
    expect(zip.readUInt16LE(cursor + 14)).toBe(33);
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    const nameInLocal = zip.readUInt16LE(localOffset + 26);
    const extraInLocal = zip.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + nameInLocal + extraInLocal;
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    const data = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed);
    entries.push({ name, data });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
