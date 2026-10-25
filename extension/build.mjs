/**
 * Bundles the Chrome extension into extension/dist.
 * esbuild does not run the Next.js build. The output is an unpacked MV3 folder.
 */
import { createRequire } from "node:module";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const dist = path.join(here, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "icons"), { recursive: true });

const common = {
  bundle: true,
  platform: "browser",
  target: "chrome120",
  alias: { "@": root },
  legalComments: "none",
  logLevel: "warning",
};

await esbuild.build({
  ...common,
  entryPoints: [path.join(here, "src/popup/main.tsx")],
  outfile: path.join(dist, "popup.js"),
  format: "esm",
  jsx: "automatic",
});

await esbuild.build({
  ...common,
  entryPoints: [path.join(here, "src/page/extract-entry.ts")],
  outfile: path.join(dist, "extract-page.js"),
  format: "iife",
});

await esbuild.build({
  ...common,
  entryPoints: [path.join(here, "src/page/select-entry.ts")],
  outfile: path.join(dist, "select-page.js"),
  format: "iife",
});

await copyFile(path.join(here, "manifest.json"), path.join(dist, "manifest.json"));
await copyFile(path.join(here, "src/popup/popup.html"), path.join(dist, "popup.html"));
await copyFile(path.join(here, "src/popup/popup.css"), path.join(dist, "popup.css"));

for (const size of [16, 32, 48, 128]) {
  await writeFile(path.join(dist, "icons", `${size}.png`), pngSquare(size));
}

/**
 * Writes a forest-and-mint PNG. No third-party image library.
 *
 * @param size - Width and height in pixels.
 * @returns A PNG buffer.
 */
function pngSquare(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = row + 1 + x * 4;
      const mint = x + y > size * 1.15;
      raw[offset] = mint ? 0xb7 : 0x28;
      raw[offset + 1] = mint ? 0xf0 : 0x7b;
      raw[offset + 2] = mint ? 0xce : 0x63;
      raw[offset + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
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
