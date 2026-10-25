/**
 * ESLint flat config.
 *
 * Next.js recommended rules, plus import boundaries so the finance engine, the
 * UI, and Convex cannot reach into each other's dependencies. The messages
 * name the owner in docs/PARALLEL_WORK.md.
 */
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const IO_AND_UI = [
  "react",
  "react/**",
  "react-dom",
  "react-dom/**",
  "next",
  "next/**",
  "convex",
  "convex/**",
  "@/convex",
  "@/convex/**",
  "@/app",
  "@/app/**",
  "@/components",
  "@/components/**",
  "@/lib/providers",
  "@/lib/providers/**",
  "@/lib/agents",
  "@/lib/agents/**",
  "@/lib/auth",
  "@/lib/auth/**",
  "@/lib/api",
  "@/lib/api/**",
  "@/lib/demo",
  "@/lib/demo/**",
  "@/data",
  "@/data/**",
  "node:fs",
  "node:fs/**",
  "node:http",
  "node:https",
  "node:net",
  "node:child_process",
  "fs",
  "fs/**",
  "http",
  "https",
  "net",
  "axios",
  "node-fetch",
  "undici",
  "@anthropic-ai/sdk",
];

/** Relative paths that would dodge the `@/` patterns above. */
const FINANCE_RELATIVE = [
  "../providers",
  "../providers/**",
  "../agents",
  "../agents/**",
  "../auth",
  "../auth/**",
  "../demo",
  "../demo/**",
  "../api",
  "../api/**",
  "../../convex",
  "../../convex/**",
  "../../app",
  "../../app/**",
  "../../components",
  "../../components/**",
  "../../data",
  "../../data/**",
];

/**
 * @param {string[]} groups
 * @param {string} message
 */
function ban(groups, message) {
  return [
    "error",
    {
      patterns: [
        {
          group: groups,
          message,
        },
      ],
    },
  ];
}

const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
      "extension/dist/**",
    ],
  },
  {
    files: ["extension/**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        chrome: "readonly",
      },
    },
  },
  {
    files: ["lib/finance/**/*.ts"],
    rules: {
      "no-restricted-imports": ban(
        [...IO_AND_UI, ...FINANCE_RELATIVE],
        "lib/finance is pure. Import types from @/lib/contracts only. See docs/PARALLEL_WORK.md.",
      ),
    },
  },
  {
    files: ["lib/contracts/**/*.ts"],
    rules: {
      "no-restricted-imports": ban(
        [
          "react",
          "react/**",
          "next",
          "next/**",
          "convex",
          "convex/**",
          "@/lib/finance",
          "@/lib/finance/**",
          "@/lib/demo",
          "@/lib/demo/**",
          "@/lib/providers",
          "@/lib/providers/**",
          "@/lib/agents",
          "@/lib/agents/**",
          "@/app",
          "@/app/**",
          "@/components",
          "@/components/**",
          "node:fs",
          "node:fs/**",
        ],
        "Contracts may depend on zod and on other files in lib/contracts. They must not depend on features.",
      ),
    },
  },
  {
    files: ["lib/providers/**/*.ts", "lib/agents/**/*.ts"],
    rules: {
      "no-restricted-imports": ban(
        [
          "react",
          "react/**",
          "next",
          "next/**",
          "convex",
          "convex/**",
          "@/lib/finance",
          "@/lib/finance/**",
          "@/lib/demo",
          "@/lib/demo/**",
          "@/components",
          "@/components/**",
          "@/app",
          "@/app/**",
        ],
        "Provider adapters depend on @/lib/contracts. They do not import the optimizer, the UI, or fixtures.",
      ),
    },
  },
  {
    files: ["components/**/*.{ts,tsx}", "app/**/*.tsx"],
    rules: {
      "no-restricted-imports": ban(
        [
          "convex",
          "convex/**",
          "@/convex",
          "@/convex/**",
          "@/lib/finance",
          "@/lib/finance/**",
          "@/lib/providers",
          "@/lib/providers/**",
          "@/lib/agents",
          "@/lib/agents/**",
          "@/lib/auth",
          "@/lib/auth/**",
        ],
        "UI reads fixtures or HTTP snapshots. It does not import Convex, the finance engine, or provider adapters.",
      ),
    },
  },
  {
    files: ["convex/**/*.ts"],
    rules: {
      "no-restricted-imports": ban(
        [
          "react",
          "react/**",
          "next",
          "next/**",
          "@/lib/finance",
          "@/lib/finance/**",
          "../lib/finance",
          "../lib/finance/**",
          "@/components",
          "@/components/**",
          "@/app",
          "@/app/**",
          "@/lib/demo",
          "@/lib/demo/**",
        ],
        "Convex stores and authorizes. The Next handler runs the finance engine and then calls a mutation.",
      ),
    },
  },
];

export default config;
