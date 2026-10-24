/**
 * Shared formatting for TypeScript, JSON, and Markdown.
 * CI runs `pnpm format:check`. Do not reformat `pnpm-lock.yaml`.
 *
 * Next.js rewrites `tsconfig.json` with `comment-json` (`stringify(value, null, 2)`),
 * which puts every array element on its own line. Prettier's default print width
 * collapses those short arrays, so the next `next dev` / `next build` that adds an
 * option fails `format:check` in CI. `printWidth: 1` makes Prettier emit the same
 * shape Next writes. Leave this override in place.
 */
const config = {
  printWidth: 100,
  singleQuote: false,
  trailingComma: "all",
  semi: true,
  proseWrap: "always",
  overrides: [
    {
      files: "tsconfig.json",
      options: {
        printWidth: 1,
      },
    },
  ],
};

export default config;
