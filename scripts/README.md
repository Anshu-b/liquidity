# `scripts`

Command-line tools. Two of them run. The rest exit 2 so a stub cannot be reported as a finished
benchmark or a finished provider check.

## Owns

| Script                   | Command                 | Exit                                                                                                                                                               |
| ------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `validate-seeds.ts`      | `pnpm validate-seeds`   | 0 when the oracles match, 1 otherwise.                                                                                                                             |
| `credentials-check.ts`   | `pnpm check:providers`  | 0. Prints `SET` or `MISSING` only. `--strict` exits 1 if a sponsor-path variable is missing.                                                                       |
| `smoke-providers.ts`     | `pnpm smoke:providers`  | 0 when each configured provider passes or is skipped. 1 when a live call fails. Not part of `pnpm verify`.                                                         |
| `smoke-market.ts`        | `pnpm smoke:market`     | 0 when the Alpaca gate is closed or AAPL and BTC/USD return live bars. 1 when the gate is open and a symbol falls back. Prints no keys. Not part of `pnpm verify`. |
| `integration-pending.ts` | `pnpm test:integration` | 0 when `tests/integration` passes. Not a live provider pass.                                                                                                       |
| `benchmark.ts`           | `pnpm benchmark`        | 0. Writes `data/testing/benchmark-results.json`.                                                                                                                   |
| `reset-demo.ts`          | `pnpm reset-demo`       | 2. Agent B and E reset a session. This script deletes nothing.                                                                                                     |
| `demo-reset.ts`          | `pnpm demo:reset`       | 0 when a running dev server discards memory or resets the cookie sessions. 1 if it cannot.                                                                         |
| `evidence-report.ts`     | `pnpm evidence-report`  | 2. Nothing is written.                                                                                                                                             |

## Public interface

The package.json script names. `validate-seeds` imports `@/lib/demo` and calls `assertAlexOracle`
and `assertJordanOracle`.

## Must not

Print environment values. Write a fake benchmark JSON. Claim a provider was called. Read a file from
outside the repo that might be a personal export.
