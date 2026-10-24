/**
 * @module
 * Opaque ids and the session token.
 * The token is 32 bytes (256 bits), hex-encoded. It is returned once and never stored.
 */

import { toHex } from "./crypto";

/** Session tokens are 64 hex characters. Shorter or longer values fail auth. */
export const SESSION_TOKEN_LENGTH = 64;

/**
 * Draws random bytes from the platform CSPRNG.
 *
 * @param size - Number of bytes.
 * @returns Lowercase hex, two characters per byte.
 * Side effects: none beyond the CSPRNG read.
 */
export function randomHex(size: number): string {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/**
 * Builds a contract id: a short prefix, an underscore, and 16 random bytes of hex.
 * The result matches `idSchema` (starts alphanumeric, at most 81 characters).
 *
 * @param prefix - Short label such as `ses` or `aud`. Letters only.
 * @returns The id.
 * Side effects: reads the CSPRNG.
 */
export function randomId(prefix: string): string {
  return `${prefix}_${randomHex(16)}`;
}

/**
 * Creates the 256-bit session token.
 *
 * @returns 64 lowercase hex characters. Treat this as a secret.
 * Side effects: reads the CSPRNG.
 */
export function randomToken(): string {
  return randomHex(32);
}
