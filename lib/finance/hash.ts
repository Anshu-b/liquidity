/**
 * @module
 * Deterministic fingerprint of a planning snapshot.
 *
 * The hash identifies the inputs. It is not a security digest. A later event
 * that changes the hash invalidates a stored plan. Wall-clock time is not an input.
 */

/**
 * @param value - JSON-like snapshot. Object keys are sorted. `undefined` is dropped.
 * @returns A canonical JSON string.
 * Side effects: none.
 */
function canonical(value: unknown): string {
  if (value === undefined) {
    return "null";
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonical(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
}

/**
 * FNV-1a 64-bit over the canonical JSON of `value`.
 *
 * @param value - Snapshot fragment. Key order does not matter.
 * @returns 16 lowercase hex characters.
 * Side effects: none.
 */
export function stableHash(value: unknown): string {
  const json = canonical(value);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let index = 0; index < json.length; index += 1) {
    hash ^= BigInt(json.charCodeAt(index));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}
