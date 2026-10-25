# Explainable strategy comparison

The optimizer still chooses the plan. This layer reads that decision and says why each candidate is
ranked or rejected. It does not re-rank `optimizeFunding`, and it does not claim a universal
economic optimum when risk weighting is undefined.

`FundingPlan` is unchanged. `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. The comparison is an
optional sibling on `POST /api/plan` and on the liquidation analysis response. It is not stored on
the plan row.

## Reason codes

`reasonCodes` is an additive field on `StrategyCandidateEvaluation`. The set is:

| Code                     | When it is attached                                                                                                                                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `blocked_by_policy`      | A feasibility sentence or sale-leg violation names a policy block: sales disallowed, borrowing disallowed, buffer ignored, pledged collateral, `POLICY_ASSET_PROTECTED`, `POLICY_MIN_HOLDING`, `SALES_NOT_ALLOWED`, or another `POLICY_` hard code.                                     |
| `insufficient_liquidity` | The conditional lane is short, property equity is not spendable, or a draw exceeds available credit. Also used when a rejected sale bundle has a funding shortfall.                                                                                                                     |
| `settlement_too_late`    | A feasibility reason or, only when the plan is already infeasible, an explanation fact says the cash cannot settle in time (`cannot settle`, `SETTLEMENT_AFTER_DEADLINE`, `which is after the payment`, `earliest settlement is`). A feasible plan does not keep this code.             |
| `unapproved_credit`      | Hypothetical financing, a facility that requires an application, or a source that is not an existing facility.                                                                                                                                                                          |
| `unfavorable_cost`       | The candidate is feasible and its server `estimatedCostCents` is strictly greater than the recommended candidate's server total. It does not remove the candidate.                                                                                                                      |
| `portfolio_risk`         | An engine risk flag (`crypto_volatility`, `collateral_call_risk`, `concentrated_sale`, `market_drop_stress`, `home_foreclosure_exposure`, `asset_policy_avoided`) or a liquidation `POLICY_AVOID_SELLING` / `COLLATERAL_SHORTFALL` warning. It does not remove the candidate by itself. |
| `insufficient_data`      | Ambiguous or stale marks, a pledged position with no breakdown, an unverified inflow is not this code. A rejected candidate that has no harder code gets this one so the rejected list is never unexplained.                                                                            |

Codes are ordered by `STRATEGY_REASON_CODES`. They are copied from `evaluateFeasibility` (which
calls `validateSaleLegs` when the snapshot has asset policies), from liquidation hard violations,
from engine risk flags, or from the cost comparison above. The module does not invent a code for a
candidate the engine did not evaluate.

`portfolio_risk` and `unfavorable_cost` are annotations. The hard disqualifiers are the other five
codes, together with `feasibility.feasible === false`.

## What the screen shows

`compareStrategyCandidates` walks the chosen plan first, then the other enumerated candidates, in
the order `optimizeFunding` already returned. Eligible rows are the feasible ones, at most five.
`omittedFeasibleCount` is how many feasible candidates the cap hid. Those extras are not moved onto
the rejected list.

Each card shows:

- rank, with rank 1 labeled "Why recommended"
- the server `estimatedCostCents` through `MoneyFigure`
- each `costBreakdown` line, also through `MoneyFigure`

When the breakdown sums to the server total, those lines are copied. When it does not, the breakdown
is replaced with a single `modeled_cash_cost` line equal to the server total. A null total has an
empty breakdown. The displayed cents are the server cents.

Rejected rows are labeled "Why not {label}" and list their reason badges and the feasibility
sentences. A rejected instrument from `excludedInstruments` uses the engine's exclusion sentence as
its fact.

`US_EQUITY:NVDA` is never eligible. A sale leg whose canonical key is `US_EQUITY:NVDA`, or a
liquidation leg whose symbol is `NVDA`, is rejected with `blocked_by_policy` and the fact
`US_EQUITY:NVDA is never_sell and is not an eligible sale.` The contract rejects a comparison that
puts that key on an eligible row. Jordan's seed has no NVDA holding. The guard still applies when a
caller adds one.

When every candidate fails, `eligible` is empty, `recommendedId` is null, and `headline` is exactly
`No feasible strategy under these constraints`. The screen renders that sentence and does not invent
a runner-up.

The preference note states the current order: full coverage, then lowest modeled cash cost, then
lower risk category, then fewer actions. A cheaper sale can outrank a calmer one. That is a
tradeoff. It is not an optimality claim.

## Where it is built

`lib/finance/strategyComparison.ts` exports:

- `compareStrategyCandidates` for a funding decision
- `explainLiquidationRanking` for an already sorted sale ranking
- `explainBlockedSales` when the persona policy disallows sales

`app/api/_lib/planning.ts` attaches `comparison` on every plan response: the first store, a hash
match, and an already-stored plan. It uses the same stamped plan the handler stores. The liquidation
route attaches `comparison` from the ranking, or from `explainBlockedSales` when sales are off.
Dollar amounts stay the engine's cents.

The UI is `components/demo/explain/*`. Autopilot and Capital Studio render it under the existing
strategy cards. The sale comparison renders it when the analysis body parses as a
`StrategyComparison`. Fixture screens that never called the engine omit the panel. No fourth page is
added. Presenter mode stays the nine steps in `components/demo/presenter/script.ts`.

## Claude

A "Rephrase the facts" button calls the existing `POST /api/assistant` route. The prompt is the
deterministic facts plus an instruction not to add a dollar amount, a tax, a ranking, or a reason
that is not already written there. The card figures are not replaced by the answer. The button is
absent on the liquidation panel, which has no funding plan id to send. The button is a write (an
assistant call). Replay does not press it.

A fixture answer is labeled "Fixture rephrase". A live answer is labeled "Live rephrase". The
route's existing citation rules still apply. This module does not log the model text.
