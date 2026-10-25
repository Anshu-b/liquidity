# Experience extension gap map

Preflight for Engineering Addendum 2 (`docs/ADDENDUM_EXPERIENCE_EXTENSION.md`). This maps the spec
onto the code that is actually in the repo. It is not a claim that later phases are done.

## What already exists

- Pure engine in `lib/finance`: `projectDailyBalances`, `optimizeFunding`, `evaluateFeasibility`,
  `estimateCashCost`, guardrails via `validateSaleLegs`. Same snapshot, same plan. No clock and no
  network.
- Cash simulation already refuses to apply a future `card_payment` transaction when an unpaid
  `credit_card_statement` obligation names that card (`simulate.ts`). That is the existing
  no-double-count rule for posted payments. It does not model a new purchase.
- Alex and Jordan seeds, the $1,519 and $3,709 identities, and session isolation through the memory
  gateway and `POST /api/scenarios` (that route writes).
- `/demo` is one of three pages. Autopilot already shows a sampled checking chart (`CashForecast`)
  from screen-model anchors, not a three-lane server forecast.
- Motion primitives live in `components/motion` and honor `prefers-reduced-motion`.

## What this work adds

| Spec piece                   | Gap                                                                                                      | Where it lands                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `evaluateScenarioImpact`     | No function returns baseline, unfunded hypothetical, and optimized lanes for a draft change.             | `lib/finance/scenarioImpact.ts`, exported from `@/lib/finance`         |
| `purchase` change            | Engine overrides can resize an existing purchase obligation. They do not model debit versus card timing. | Proposed-change union on the evaluator                                 |
| `POST /api/scenario-preview` | No read-only preview route. `POST /api/scenarios` persists an event and bumps the version.               | `app/api/scenario-preview/route.ts`                                    |
| Timeline and Scenario Lab    | Not mounted.                                                                                             | Phase 2, `components/demo/timeline` and `components/demo/scenario-lab` |
| Features C, D, E             | Explainability, activity replay, and the extension are other agents.                                     | Not this branch                                                        |

## Facts the implementation has to respect

- `HorizonDays` is only `60` or `180`. A 7- or 30-day chart slices a 60-day engine run. It does not
  add an enum member.
- Alex's card has statement balance $3,000 due `2026-11-05`, current balance $3,400,
  `gracePeriodAssumed: true`, and no `statementCloseDate`, `creditLimitCents`, or
  `availableCreditCents`. A new purchase must not increase the issued statement. Capacity is unknown
  unless a limit is present. The evaluator must not invent one.
- Payroll inflows are `verified: false`. Delaying one moves `expectedOn` only.
- `lib/finance` cannot import the UI, Convex, or `lib/demo`. The route loads the session, applies
  already-recorded scenario events, then calls the evaluator.
- The preview must not call `storePlan`, `injectScenario`, or the action gateway.
- Charts in the next phase may only plot points the preview returns.

## Explicitly untouched

`components/demo/explain/**`, `components/demo/activity/**`, `app/api/activity/**`, `extension/**`,
`app/api/extension/**`, demo oracle JSON, and `CONTRACT_SCHEMA_VERSION`. No `reasonCode` field is
added to candidate evaluation.
