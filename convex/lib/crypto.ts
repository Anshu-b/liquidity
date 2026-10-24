/**
 * @module
 * SHA-256 helpers for the session token and the audit chain.
 * Uses Web Crypto so the same code runs in the Convex isolate and in Vitest.
 */

/**
 * Hex-encodes a SHA-256 digest.
 *
 * @param value - UTF-8 text. Not logged by this function.
 * @returns 64 lowercase hex characters.
 * Side effects: none.
 */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

/**
 * Compares two hex digests without stopping at the first mismatch.
 *
 * @param left - Expected digest.
 * @param right - Presented digest.
 * @returns True when every character matches and the lengths match.
 * Side effects: none.
 */
export function hexEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

/**
 * Encodes random bytes as lowercase hex.
 *
 * @param bytes - Raw bytes from `crypto.getRandomValues`.
 * @returns Two hex characters per byte.
 * Side effects: none.
 */
export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
