# `tests/integration`

Agent E adds tests that boot the route handlers or a Convex dev deployment.

`pnpm test:integration` currently runs `scripts/integration-pending.ts` and exits 2. Do not change
that script to exit 0 until a test actually ran. A skipped provider call is not a passing
integration.

Tests must not print secrets and must not use a persona other than the fictional seeds.
