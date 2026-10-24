/**
 * @module
 * Removes credential-shaped text from logs and thrown messages.
 */

/**
 * Masks query-string keys and known token prefixes.
 *
 * @param value - Text that might contain a credential.
 * @returns The same text with those credentials replaced.
 * Side effects: none.
 */
export function redactSecrets(value: string): string {
  return value
    .replace(/([?&]key=)[^&\s#]+/gi, "$1<redacted>")
    .replace(/(Bearer\s+)\S+/gi, "$1<redacted>")
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-<redacted>")
    .replace(/cr_sk_[A-Za-z0-9_-]+/g, "cr_sk_<redacted>")
    .replace(/capi_[A-Za-z0-9_-]+/g, "capi_<redacted>");
}

/**
 * @param value - Text about to be logged or returned to a caller.
 * @returns True when the text still looks like a credential.
 * Side effects: none.
 */
export function looksLikeSecret(value: string): boolean {
  return /api[_-]?key\b|bearer\s+[A-Za-z0-9._-]{8,}|sk-ant-|cr_sk_|capi_|[?&]key=[^&\s#<]/i.test(
    value,
  );
}
