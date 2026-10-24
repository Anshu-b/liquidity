/**
 * @module
 * Rejects audit deltas that look like credentials.
 * This is a backstop. Callers still must not put raw provider bodies in `delta`.
 */

const SECRET_LEAK =
  /(api[_-]?key|bearer\s+|sk-ant-|BEGIN [A-Z ]*PRIVATE|CONVEX_DEPLOY|sessionToken|sessionSecret)/i;

/**
 * Walks a JSON-like value looking for credential-shaped text.
 *
 * @param value - Proposed audit delta, reason, or error code.
 * @returns True when the value must not be stored.
 * Side effects: none.
 */
export function containsSecret(value: unknown): boolean {
  if (typeof value === "string") return SECRET_LEAK.test(value);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return false;
  if (Array.isArray(value)) return value.some((item) => containsSecret(item));
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(
      ([key, item]) => SECRET_LEAK.test(key) || containsSecret(item),
    );
  }
  return false;
}
