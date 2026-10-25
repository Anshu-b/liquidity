# Scenario evaluator

`evaluateScenarioImpact` is the shared dry-run. The demo lab and a future
`POST /api/purchase-impact` both call it. The UI does not. Import the function from `@/lib/finance`
and the wire types from `@/lib/contracts`.

```ts
import { evaluateScenarioImpact, type ScenarioSnapshot } from "@/lib/finance";
import type { Policy, ProposedChange, ScenarioImpact } from "@/lib/contracts";

const impact: ScenarioImpact = evaluateScenarioImpact(snapshot, proposedChanges, policy, asOfDate);
```

## Contract

```ts
function evaluateScenarioImpact(
  snapshot: ScenarioSnapshot,
  proposedChanges: readonly ProposedChange[],
  policy: Policy,
  asOfDate: IsoDate,
): ScenarioImpact;
```

| Argument          | Units                   | Meaning                                                                                                                                |
| ----------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot`        | cents, `YYYY-MM-DD`     | Balances, bills, inflows, holdings, asset policies. `snapshotVersion` is echoed and never incremented. `horizonDays` is `60` or `180`. |
| `proposedChanges` | see below               | At most 8. At most one `purchase`. Order is part of the hash.                                                                          |
| `policy`          | cents and business days | The stored policy. Floor changes overlay a copy. This argument wins over any policy on the snapshot.                                   |
| `asOfDate`        | `YYYY-MM-DD`            | Wins over `snapshot.asOfDate`. The plan timestamp is `{asOfDate}T00:00:00.000Z`. The clock is not read.                                |

Returns `ScenarioImpact`. `readOnly` is `true`. `strategy.persisted` is `false`. `lanes.optimized`
is `null` when the hypothetical plan's status is `infeasible`. A `conditional` plan is still a lane:
it depends on unverified income and must be labeled that way.

Throws `FinanceError` with code `invalid_scenario` for a second purchase, a date outside the engine
horizon, an unknown inflow or account, a payroll delay outside 0–14, or a market stress other than
`0`, `0.1`, `0.2`, or `0.3`. Ledger errors from the wrapped engine (`duplicate_transaction`,
`fractional_cents`, `unbalanced_transfer`) propagate. Nothing is written. The arguments are not
mutated.

`scenarioHash` is 16 hex characters from the as-of date, horizons, the passed policy, the recorded
stress, the changes, and the two forecast hashes. The same inputs return the same JSON, including
plan `createdAt`. HTTP `requestId`, `clientNonce`, and clamp notes are not inputs.

`previewHorizonDays` of `7` or `30` slices the returned lanes. The engine still runs `horizonDays`.
A 30-day slice is 31 rows (`asOf` through `asOf + 30`).

## What it wraps

Baseline calls `optimizeFunding` on a copy with no draft changes. That forecast is `lanes.baseline`
and is the canonical engine forecast (T01).

`lanes.disrupted` calls `projectDailyBalances` on the changed copy with no new funding actions.
Unverified inflows stay out of `protectedClosingCents`.

`lanes.optimized` is `optimizeFunding` on the changed copy when that plan is not `infeasible`.
Feasibility and uncovered cents come from `evaluateFeasibility`. Asset policies on the snapshot are
passed through, so a never-sell rule still removes a sale.

`comparison.incrementalFundingNeededCents` is the change in non-`checking_cash` action amounts when
the hypothetical plan is feasible, else the uncovered floor gap. It may be negative. Headroom is
minimum closing checking minus that lane's floor, in cents.

## Proposed changes

| `type`           | Fields                                                                           | Effect                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `payroll_delay`  | `days` 0–14, optional `inflowId`                                                 | Adds calendar days to `expectedOn`. Does not set `verified` or `receivedOn`. `0` is a no-op. Omitted id moves the earliest unverified inflow. |
| `checking_floor` | `checkingFloorCents`                                                             | Replaces the floor for the hypothetical only.                                                                                                 |
| `savings_floor`  | `savingsFloorCents`                                                              | Same, for savings.                                                                                                                            |
| `expense`        | `amountCents`, `dueOn`, optional `title`                                         | A checking debit. `0` adds nothing.                                                                                                           |
| `market_stress`  | `dropRatio` `0` \| `0.1` \| `0.2` \| `0.3`                                       | Haircut for this draft. `0.25` is the recorded demo event, not a lab value.                                                                   |
| `borrowing_apr`  | `annualRate` in `0..1`, optional `accountId`                                     | Changes APR only on an account that already has one. Otherwise warning `borrowing_apr_not_configured`. No facility is created.                |
| `purchase`       | `purchase` (`PurchaseDraft`), optional `paymentMethod`, optional `cardAccountId` | One reviewed draft per call. `checking` is a debit. `credit_card` is a card. An omitted method is not applied.                                |

## Purchase semantics

The purchase change carries a `PurchaseDraft` from `lib/contracts/extension.ts`. The cents are
`purchase.amountCents`. The date is `purchase.intendedPurchaseOn`. The merchant is
`purchase.merchant`. `paymentMethod: "checking"` is the debit path below.
`paymentMethod: "credit_card"` is the card path. When `paymentMethod` is omitted, cash and the card
do not change, affordability is `insufficient_data`, and the rejection is `payment_method_required`.

`taxAndShippingIncluded` and `confidence` add assumptions and warning codes. They do not change the
cents. An item price or a subtotal is not expanded into a checkout total.

`toPurchaseImpactResult(impact, requestId)` copies that preview into `PurchaseImpactResult`.
`requestId` is not hashed. Forecast arrays longer than 120 rows are cut, with warning
`forecast_truncated`. The function parses `purchaseImpactResultSchema` and throws `invalid_scenario`
when the preview has no purchase draft or the payload does not match. `POST /api/purchase-impact`
calls these two functions and does not write. The route's auth, rate limit, and horizon are
`docs/extension.md`.

Debit (`paymentMethod: "checking"`):

- Checking loses `amountCents` on `purchaseOn`. `immediate.debitCashDeltaCents` is the negative of
  that amount.
- No card balance and no card obligation change.
- A future date is an `expense` transaction, so the payment buffer cannot pull it earlier.
- A purchase on the as-of date is an obligation due that day, because a transaction booked on the
  as-of date is already in the opening balance and would be ignored.
- The cash leaves once.

Credit card (`paymentMethod: "credit_card"`):

- Checking does not move on the purchase date.
- The issued `credit_card_statement` amounts are not increased. `existingStatementUnchanged` is
  true.
- A purchase on or before `statementCloseDate` is payable on that cycle's `dueDate`, including when
  an unpaid statement balance already exists. The issued balance is not increased. The new charge is
  a separate obligation on the same due date. Timing confidence is `confirmed`.
- A purchase after the close, or a card with no close date and an existing statement, is payable
  `30` calendar days after `dueDate`. Assumption id `estimated-card-cycle-30-days`, verification
  `estimated`. That length is not a statement term from the issuer. A card with no close date and no
  issued statement uses the stored due date with confidence `estimated`.
- If `dueDate` is missing, no repayment date is invented. Warning `card_due_date_unknown`. Timing
  confidence is `unknown`.
- `gracePeriodAssumed: true` does not add interest to the cash forecast. A missing flag does not
  invent a grace period (`grace_period_unknown`).
- Available credit is `availableCreditCents` when that field exists. If it is absent and both
  `creditLimitCents` and `currentBalanceCents` exist, available credit is the limit minus the
  current balance (assumption `card-available-credit-is-limit-minus-current`). Otherwise capacity is
  `unknown` and no limit is invented.
- When the purchase exceeds known available credit, `applied` is false, the lanes ignore the
  purchase, and `rejectionReasons` contains `card_available_credit_insufficient`.
- Unknown capacity still models timing, sets affordability to `insufficient_data`, and omits
  `cardAvailableCreditDeltaCents`.
- The new repayment is one `credit_card_statement` obligation. It is not also an expense. The
  original statement is still paid once. The purchase is not paid twice.

`purchase.affordability` is `not_safely_funded` when the method is rejected or the plan is
infeasible, `insufficient_data` when card capacity is unknown, `tradeoffs` when the plan is
conditional or needs external funding, and `covered` only when none of those apply.

`purchase.existingObligations` lists the bills that were already on the snapshot.

`safeToSpend` is filled by `assessSafeToSpend` on the baseline input and on the draft input. It is
the largest additional immediate checking outflow that still clears confirmed bills from verified
cash. It is not the lowest `protectedClosingCents` in a forecast. Both cents are null when checking
is not verified (`insufficient_verified_data`). The search returns `0` or a positive amount. It does
not return a negative, and the pair is not part of `scenarioHash`.

`toPurchaseImpactResult` copies that pair. One case is signed, and only on `PurchaseImpactResult`: a
checking debit that was applied, whose after figure is `0`, and whose `amountCents` is greater than
`beforeCents`. `afterCents` becomes `beforeCents - amountCents`. That negative is how far the debit
exceeds protected safe to spend. It is not a cash balance. Card purchases and an omitted payment
method keep the non-negative search, including when available credit is unknown. Unknown credit
stays `card_available_credit_unknown` and does not invent a limit. The popup uses the signed debit
gap for the shortfall sentence. It does not show the card pair as that gap.

## HTTP

`POST /api/scenario-preview` is demo-cookie scoped. The body is:

```ts
{
  expectedSnapshotVersion: number,
  clientNonce: string,          // `[A-Za-z0-9_-]{1,64}`, echoed, not hashed
  previewHorizonDays?: 7 | 30 | 60 | 180,  // default 30
  engineHorizonDays?: 60 | 180,            // default 60
  clampProfile?: "alex_lab" | "jordan_lab" | "none",
  changes: ProposedChange[]
}
```

A stale `expectedSnapshotVersion` is `409 STALE_VERSION` and does not compute. Invalid dates,
negative amounts, and a preview longer than the engine horizon are `400`. More than 30 calls for one
session in 10 seconds is `429`.

`alex_lab` clamps checking floors into `$500`–`$3,000` (`50000`–`300000` cents) and expense or
purchase amounts into `$0`–`$6,000` (`600000` cents, purchases at least 1 cent). The response
`clamps` array records the requested and applied values. `jordan_lab` and `none` keep the schema
bounds (amounts up to `$100,000`).

The handler loads the session workspace, applies already recorded scenario events, then calls the
evaluator. A lab `payroll_delay` therefore adds days on top of a delay that was already injected. On
a fresh Alex session, `days: 8` lands on `2026-11-07` and the hypothetical non-checking funding is
the delayed oracle. The route does not call `storePlan` or `injectScenario`.

`snapshotFromWorkspace` in `app/api/_lib/scenarioPreview.ts` is the assembly step a purchase-impact
handler should reuse. Pass one `purchase` change. Do not also send an `expense` for the same item.

Charts must plot `lanes.*.checkingClosingCents` or `savingsClosingCents` and the reserve floors on
`reserves`. `selectForecastAccount` in `components/demo/timeline/series.ts` only chooses those
fields. `shouldApplyPreviewResponse` drops a response whose nonce or snapshot version is no longer
the one on screen.

## Demo lab

The lab in `components/demo/scenario-lab` is a draft. It calls this route and does not call
`injectScenario` or `storePlan`. `scenario-funding` is `comparison.hypotheticalRaisedCents`. The
stored recommendation stays on `funding-total`. The chart plots preview rows only, and only after a
response for the open draft. A collapsed lab does not send a request. Fixture mode does not send one
either.
