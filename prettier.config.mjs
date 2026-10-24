/**
 * Shared formatting for TypeScript, JSON, and Markdown.
 * CI runs `pnpm format:check`. Do not reformat `pnpm-lock.yaml`.
 */
const config = {
  printWidth: 100,
  singleQuote: false,
  trailingComma: "all",
  semi: true,
  proseWrap: "always",
};

export default config;
