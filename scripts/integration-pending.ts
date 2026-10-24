/**
 * Runs the route and engine integration tests.
 * This is not a provider pass. Live sponsor calls stay in `pnpm smoke:providers`.
 */
import { spawnSync } from "node:child_process";

const result = spawnSync("pnpm", ["exec", "vitest", "run", "tests/integration"], {
  stdio: "inherit",
});
if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}
console.error("Route and engine integration passed. This is not a provider pass.");
