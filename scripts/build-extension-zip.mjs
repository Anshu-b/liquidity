/**
 * Builds the Chrome extension and writes a reproducible zip.
 * Same sources and the same Node zlib produce the same bytes on every run.
 * The script packages the current extension tree. It has no persona list, so a
 * later pairing change is included the next time it runs.
 */
import { spawnSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "extension", "dist");
const zipName = "liquidity-extension.zip";
const zipPath = path.join(distDir, zipName);
/** DOS time 00:00:00 and DOS date 1980-01-01. Both are fixed so the archive bytes do not change. */
const ZIP_TIME = 0;
const ZIP_DATE = (1 << 5) | 1;

/**
 * Packs files into a ZIP archive.
 *
 * @param entries - Each name is a slash-separated relative path. `data` is the raw file bytes.
 *   Names are sorted by UTF-8 code units. The DOS timestamp is 1980-01-01 00:00:00.
 * @returns The ZIP bytes. The same entries always return the same buffer.
 * @throws When a name is empty, absolute, or contains `..` or a backslash, when two names match,
 *   or when a size does not fit in 32 bits.
 * Side effects: none.
 */
export function deterministicZip(entries) {
  const sorted = [...entries].sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  if (sorted.length > 0xffff) throw new Error("zip has more than 65535 entries");
  for (let index = 0; index < sorted.length; index += 1) {
    assertZipName(sorted[index].name);
    if (index > 0 && sorted[index].name === sorted[index - 1].name) {
      throw new Error(`duplicate zip entry: ${sorted[index].name}`);
    }
  }

  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of sorted) {
    const data = Buffer.from(entry.data);
    const name = Buffer.from(entry.name, "utf8");
    if (data.length > 0xffffffff) throw new Error(`zip entry is too large: ${entry.name}`);
    const crc = crc32(data);
    const stored = data.length === 0;
    const compressed = stored ? Buffer.alloc(0) : deflateRawSync(data, { level: 9 });
    const method = stored ? 0 : 8;
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(method),
      u16(ZIP_TIME),
      u16(ZIP_DATE),
      u32(crc),
      u32(compressed.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      compressed,
    ]);
    locals.push(local);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(method),
        u16(ZIP_TIME),
        u16(ZIP_DATE),
        u32(crc),
        u32(compressed.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]),
    );
    offset += local.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(sorted.length),
    u16(sorted.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, end]);
}

/**
 * Reads the unpacked extension folder.
 *
 * @param directory - `extension/dist` after `extension/build.mjs`. Paths in the result use `/`.
 * @returns File entries, excluding `liquidity-extension.zip`.
 * @throws When the folder or a file in it cannot be read.
 * Side effects: none. Does not write the zip.
 */
export async function readExtensionDist(directory) {
  const entries = [];
  async function walk(current) {
    const children = await readdir(current, { withFileTypes: true });
    children.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const child of children) {
      if (child.name === ".DS_Store") continue;
      const full = path.join(current, child.name);
      if (child.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!child.isFile()) continue;
      const name = path.relative(directory, full).split(path.sep).join("/");
      if (name === zipName) continue;
      entries.push({ name, data: await readFile(full) });
    }
  }
  await walk(directory);
  return entries;
}

async function main() {
  const build = spawnSync(process.execPath, [path.join(root, "extension", "build.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
  if (build.status !== 0) process.exit(build.status ?? 1);

  const entries = await readExtensionDist(distDir);
  if (!entries.some((entry) => entry.name === "manifest.json")) {
    throw new Error("extension dist is missing manifest.json");
  }
  const zip = deterministicZip(entries);
  const again = deterministicZip(entries);
  if (!zip.equals(again)) throw new Error("extension zip was not byte-stable");
  await writeFile(zipPath, zip);
  console.log(`Wrote extension/dist/${zipName} (${zip.length} bytes, ${entries.length} files).`);
}

function assertZipName(name) {
  if (typeof name !== "string" || name.length === 0) throw new Error("zip entry name is empty");
  if (name.includes("\\") || name.startsWith("/") || /^[A-Za-z]:/.test(name)) {
    throw new Error(`zip entry name must be a relative slash path: ${name}`);
  }
  const parts = name.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error(`zip entry name must be a relative slash path: ${name}`);
  }
}

function u16(value) {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) await main();
