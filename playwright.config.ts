/**
 * Playwright is installed so later UI work can add browser coverage.
 * CI does not run it, and this scaffold does not download a browser binary
 * as part of `pnpm test`.
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
    video: "on",
  },
  webServer: {
    command: "pnpm exec next dev --port 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      LIQUIDITY_CONVEX_DRIVER: "memory",
      LIQUIDITY_PROVIDER_MODE: "fixture",
      LIQUIDITY_EXTENSION_ORIGINS: "chrome-extension://dbiapegagmglnolinhecelcjklpobnkj",
      // Placeholder only. Plan chat sends it to the loopback probe when a guard fails.
      ANTHROPIC_API_KEY: "sk-ant-e2e-placeholder",
      PLAN_CHAT_MESSAGES_URL: "http://127.0.0.1:3999/v1/messages",
    },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
