# `lib/finance`

Pure funding engine. Agent A replaces every throw with a deterministic implementation. The scaffold
exports the signatures so callers know the shape.

## Owns

| File             | Signature                                                |
| ---------------- | -------------------------------------------------------- |
| `money.ts`       | `allocateCents`, `simpleInterestCents`                   |
| `dates.ts`       | `isBusinessDay`, `businessDaysBefore`, `addBusinessDays` |
| `project.ts`     | `projectDailyBalances(ProjectionInput): DailyForecast[]` |
| `feasibility.ts` | `evaluateFeasibility`                                    |
| `strategies.ts`  | `enumerateFundingSources`                                |
| `optimizer.ts`   | `optimizeFunding(OptimizeInput): FundingDecision`        |
| `costs.ts`       | `estimateCashCost`                                       |
| `taxLots.ts`     | `planSpecificLotSale`                                    |
| `borrow.ts`      | `quoteExistingDraw`                                      |
| `valuation.ts`   | `estimatePropertyValue`                                  |
| `explain.ts`     | `explanationFacts`                                       |
| `baselines.ts`   | `buildBaseline`                                          |
| `index.ts`       | Re-exports the above.                                    |

`ProjectionInput` is
`{ asOfDate, horizonDays, accounts, obligations, inflows, policy, transactions }`. `OptimizeInput`
adds `obligationIds` and an optional override.

## Public interface

Import from `@/lib/finance`. Today every function throws `notImplemented`. Do not catch that and
substitute a fixture number.

## Must not import

React, Next, Convex, providers, agents, auth, `lib/demo`, `data/`, `node:fs`, `node:http`, or a
network client. `@/lib/contracts` and other files in this folder are the allowed imports. ESLint
rejects the rest, including relative paths like `../demo`.

The engine does not read `alex.expected.json`. Tests pass the seed in and compare the return value
to the oracle.
