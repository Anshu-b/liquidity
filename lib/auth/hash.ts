/**
 * @module
 * SHA-256 for demo session tokens.
 *
 * Convex stores `SHA-256(token)` in `demoSessions.secretHash` and never stores
 * the token. This helper is the same digest (UTF-8 input, lowercase hex) so a
 * route can reason about the hash without a second algorithm. It does not
 * write to Convex.
 */
/**
 * Hex-encodes SHA-256 of a session token.
 *
 * @param token - The secret. 64 lowercase hex characters when Convex minted it. Never log this.
 * @returns 64 lowercase hex characters. This is what Convex stores, not the token.
 * @throws If the Web Crypto digest fails.
 * Side effects: none.
 */
export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  let hex = "";
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
