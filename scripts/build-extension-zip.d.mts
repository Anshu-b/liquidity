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
export function deterministicZip(entries: readonly { name: string; data: Uint8Array }[]): Buffer;

/**
 * Reads the unpacked extension folder.
 *
 * @param directory - `extension/dist` after `extension/build.mjs`. Paths in the result use `/`.
 * @returns File entries, excluding `liquidity-extension.zip`.
 * @throws When the folder or a file in it cannot be read.
 * Side effects: none. Does not write the zip.
 */
export function readExtensionDist(
  directory: string,
): Promise<Array<{ name: string; data: Buffer }>>;
