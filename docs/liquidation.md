# Intelligent liquidation

Lot-level sale comparison for a net cash need. The engine proposes modeled bundles. It does not
submit an order, and it does not change the funding plan from `optimizeFunding`. Alex's $1,519 and
$3,709 identities, Ishayu's $1,873.97 chosen cost, and the HELOC exclusion stay on that other path.

Sale prices are fixture marks. A fixture price is never labeled live. Historical closes can come
from Alpaca when `LIQUIDITY_ENABLE_LIVE_MARKET_DATA=true` and both Alpaca keys are set. Those closes
feed volatility only. With the flag left false, no market request is made and the comparison matches
the fixture-only path.

## Remove the feature

1. Delete `lib/finance/liquidation.ts`, `lib/finance/portfolioRisk.ts`, and
   `lib/finance/marketMetrics.ts`.
2. Remove their exports from `lib/finance/index.ts`.
3. Delete `app/api/liquidation/route.ts` and `app/api/liquidation/history.ts`.
4. Delete `components/demo/LiquidationComparison.tsx` and `components/demo/HoldingRiskBadge.tsx`.
5. Remove the `liquidation` prop from `CapitalStudioSection` and the element in `DemoApp`.
6. Delete `tests/unit/liquidation.test.ts` and `data/testing/portfolio-policy-fixtures.json`.
7. Delete this file.

No other planner reads these modules. `optimizeFunding` does not call them.

## Restriction input

`restrictions` is the plain `EffectiveAssetRestrictions` object from
`getEffectiveAssetRestrictions(snapshot, policies)`. The ranker does not merge policies and does not
re-rank `ASSET_RULE_PRECEDENCE`. `applyHoldingCaps` shrinks lots to `groupMaxUnitsSellable`.
`validateSaleLegs` then checks the chosen quantities against the same `policies` array. An empty
policy list accepts every leg.

`canonicalInstrumentKey` builds `US_EQUITY:SYMBOL`, `US_BOND:SYMBOL`, or `CRYPTO:BASE/USD`. A crypto
symbol without a slash becomes `BASE/USD`.

`policies` is required next to `restrictions` so the leg check sees the same rows that produced the
caps. `LIQUIDITY_ENABLE_ASSET_POLICIES=false` drops saved policies before that call. The comparison
screen can still send a request-only filter. The route turns that filter into an `AssetPolicy` for
the analysis and does not store it. That filter still applies when the flag is off.

`avoid_selling` and `approval_required` are warnings (`POLICY_AVOID_SELLING`,
`POLICY_APPROVAL_REQUIRED`). Bundles that carry `POLICY_AVOID_SELLING` sort after bundles that do
not. `never_sell` and a breached floor are hard (`POLICY_ASSET_PROTECTED`, `POLICY_MIN_HOLDING`). A
null cap is not sold.

## Inputs and outputs

`rankLiquidationCandidates` is pure. Same arguments, same result. It does not read the clock, the
network, or the filesystem.

Money is integer cents. Quantities are decimal strings at 8 decimal places. Dates are `YYYY-MM-DD`.
Rates are decimals (`0.15` is 15%).

Required input:

- `snapshotVersion`, `holdings`, `restrictions`, `policies`, `marketObservations`
- `netCashNeedCents` (positive integer)
- `cashNeededOn`, `asOfDate`
- `taxAssumptions.federalLongTermRate`, `federalShortTermRate`, `stateRate`
- `taxAssumptions.lossOffsetAssumed` — omitted or any value other than `true` means off
- `executionAssumptions.equitySettlementBusinessDays`, `cryptoAccessDays`, `fixedFeeCents`
- `executionAssumptions.spreadBpsByInstrument` — optional, basis points, default 0
- `objective` — `lowest_modeled_cost`, `preserve_diversification`, or `balanced`
- `maxCandidates` — default 25, hard cap 25

Optional:

- `basisUnavailableLotIds` — those lots get null tax and null net
- `pledges` — `{ holdingId, pledgedUnits? }`. Omit `pledgedUnits` for an unknown breakdown
- `collateralLines` — outstanding cents, `maxLtv`, optional `marketDrop`
- `staleHaircutRatio` — applied only to observations with status `stale`. Default 0

A sale observation must use `provenance: "fixture"` and `source: "scenario"` or `"manual_demo"`. Any
other sale provenance throws `live_price_refused`. Status is `scenario`, `stale`, or `unavailable`.

`dailyClosesCents` may be labeled `historyProvenance: "live"` only with `historySource: "alpaca"`. A
fixture history row that names Alpaca throws `live_price_refused`. `applyDailyCloseHistory` copies
closes only for that live Alpaca pair. A scenario row is left unchanged.

The result is `{ candidates, excluded, warnings, marketEvidenceStatus, holdings, concentration }`.
Each candidate has `feasible`, `simulated: true`, legs, HHI before and after, volatility before and
after, collateral checks, score components, and sentences. `feasible` is true only when there is no
hard violation, tax and net are known, and net proceeds cover the need.

`marketEvidenceStatus` is `scenario_only`, `partial`, or `unavailable`. It is never `verified`.

Throws `FinanceError` for a bad amount, date, price, quantity, duplicate lot, inconsistent lot
totals, overlapping pledge, or bad ratio. An infeasible book returns candidates or an empty list. It
does not throw.

## Pipeline

1. **Normalize.** Canonical keys, decimal quantities, integer cents. Reject a negative price, a
   duplicate lot id, lot quantities that do not sum to the holding, and a pledge larger than the
   holding. A stored market value that differs from units times the unit price by more than one cent
   is a warning. The unit price is the one that is used.
2. **Caps.** Reserve a known pledge from the oldest lots. Pass the remainder through
   `applyHoldingCaps` in newest-lot-first order, so a floor stays on the older lots. Then run
   `validateSaleLegs` on each bundle.
3. **Price.** Use the latest fixture observation for the key. A stale row can take
   `staleHaircutRatio`. If no observation is usable, use the holding's unit price and mark the
   source `holding_mark`. Still fixture. Never invent a vendor quote.
4. **Lots.** Partial basis is `remainingBasis × quantity / lotQuantity`, half away from zero, via
   `planSpecificLotSale`. A full sale of the lot returns the whole remaining basis. Long-term means
   the trade date is more than 365 calendar days after `acquiredOn`.
5. **Search.** At most 25 distinct bundles. See below.
6. **Portfolio.** HHI and volatility on the book before the sale and after it.
7. **Settlement and pledges.** Reject a late settlement or a collateral shortfall.
8. **Sort.** Hard failures last. Then the objective. The component values are on the candidate.

Unknown-basis lots are not mixed into a priced bundle, because that would erase a known net. They
appear as their own full-lot candidate with null tax.

## Formulas

Gross proceeds for a quantity are `round(quantity × unitPriceCents)` at the 8-decimal quantity
scale, half away from zero. That is `proceedsForQuantity`.

Fees on a leg are `fixedFeeCents + spread`. Spread is `applyRatio(gross, bps / 10000)`. Missing
spread is 0. The fixed fee is charged once per leg, not once per bundle. Volume is not an input to
slippage. A missing volume is a warning, not a made-up cost.

Illustrative tax, loss offset off:

- gain = gross − allocated basis
- tax = `applyRatio(gain, federal + state)` when gain is positive, else 0
- the federal rate is the long-term rate or the short-term rate for that lot
- net = gross − fees − tax

Loss offset on, and every leg's basis known:

- sum gains inside the long-term bucket and inside the short-term bucket
- tax the bucket only when the sum is positive, at that bucket's rate
- allocate the bucket tax across positive-gain legs with `allocateCents`
- a loss leg's tax cash is 0
- the bundle tax cannot be negative

If any leg's basis is missing, that leg's gain, tax, and net are null, and the bundle's net and
immediate cash cost are null. `fundingShortfallCents` is then the entire need. The bundle is not
described as funded.

Immediate cash cost is the sum of fees and illustrative tax. It is not the principal.

Extra cash is `max(0, net − need)` when net is known. The search returns the smallest quantity it
found that clears the need, and the sentences state the overage.

HHI, on positive marks only:

```text
HHI = sum(mark_i²) / sum(mark_i)²
```

Published to 6 decimal places with half-away integer rounding. Duplicate instrument keys are summed
before the squares. A fully sold name drops out. Cash raised is not added back as a new holding.

Daily log return is `ln(close_t / close_{t-1})`. Sample variance divides by `n − 1`. Annualized
volatility is `sqrt(variance) × sqrt(factor)`, rounded to 8 decimal places.

- stock, ETF, bond: factor 252
- crypto: factor 365

Fewer than 20 log returns, a non-positive close, or a non-increasing date list withholds the number.
Ten closes are not enough.

Combined volatility uses one factor for the whole book. Weights are the marks. Covariance is the
sample covariance of aligned daily log returns. If every series has dates, a return is kept only
when the two dates are adjacent observations in every series. If no series has dates, equal lengths
are aligned by index. If the book contains both a 252-day name and a 365-day name, per-asset
volatilities are still returned and the combined number is null, with reason
`mixed_equity_crypto_calendar`.

Balanced score, lower is better, only when cost and post-sale HHI are both known:

```text
costTerm = immediateCashCostCents / netCashNeedCents
```

When post-sale volatility is also known:

```text
score = 0.50 × costTerm + 0.30 × HHI_after + 0.20 × volatility_after
```

When volatility is missing, the first two weights renormalize to 0.625 and 0.375 and the volatility
weight is 0. When cost or HHI is missing, the score is null. The candidate's sentences include the
weights. The score is not a claim that one portfolio is optimal.

## Search

The cap is 25. A larger `maxCandidates` is reduced and a warning is added.

Bundles are added in this order, skipping duplicates:

1. Each sellable lot on its own, at the smallest quantity whose net meets the need, or the whole
   available quantity when it cannot.
2. Greedy fill in three orders: lowest illustrative tax per dollar of gross, largest available mark,
   smallest available mark. Lot id breaks ties.
3. The smallest common fraction of every known-basis lot that meets the need, in millionths, then a
   lowest-tax top-up for rounding.
4. A half-and-half split for each pair among the four largest holdings.
5. If nothing feasible was produced, one bundle that sells every known-basis lot.

Sort:

1. Hard violations last.
2. Bundles that do not fund, or whose net is unknown, after bundles that fund.
3. `avoid_selling` after bundles that respect it.
4. Objective metric, ascending. Lowest cost uses immediate cash cost. Diversification uses post-sale
   HHI. Balanced uses the score above. Null metrics sort last.
5. Smaller overage, then fewer legs, then the bundle id.

The id is `lotId@quantity` joined with `+`. The objective is not part of the id, so two objectives
can be compared. `strategyType` records which sort produced the list.

## Settlement

Trade date = `asOfDate` when that day is a business day, otherwise the next business day. Business
days skip weekends and observed US federal holidays, using the same calendar as the rest of the
engine.

- Securities settle `equitySettlementBusinessDays` business days after the trade date. The scenario
  default is 1, so a Friday trade settles the following Monday.
- Crypto settles `cryptoAccessDays` calendar days after the trade date. The HTTP route uses 1. That
  is a scenario assumption, not a claim about a venue.

If any leg's `settleOn` is after `cashNeededOn`, the bundle gets `SETTLEMENT_AFTER_DEADLINE` and
`feasible` is false. Covering the need in cents does not override the date.

The HTTP route's `cashNeededOn` is the obligation due date. The handler passes
`businessDaysBefore(due, paymentBufferDays)` to the engine and returns both dates. A buffer of 0
keeps the due date.

## Pledges and collateral

- `collateralPledged: true` with no pledge row, or a pledge row that omits `pledgedUnits`, excludes
  the holding. Reason `PLEDGED_NO_BREAKDOWN`. No lot from that holding appears in a bundle.
- A numeric `pledgedUnits` is reserved from the oldest lots before `applyHoldingCaps`. A pledged
  holding with no confirmed policy would otherwise have a zero unencumbered cap. That blanket zero
  is replaced with the unpledged remainder. A confirmed `never_sell` or `min_units_held` cap is not
  lifted. `min_units_held` is applied by `applyHoldingCaps`, not by a second precedence sort.
- After the sale, each collateral line sums the remaining marks of its listed holdings. Crypto is
  skipped. A `marketDrop` of `0.25` multiplies that sum by `0.75` with `applyRatioFloor`. Capacity
  is `floor(maxLtv × stressed collateral)`. Outstanding balance above capacity adds
  `COLLATERAL_SHORTFALL`.

The route builds a line only when the account is a line of credit, has `maxLtv` and collateral
accounts, and either has a positive outstanding balance or a pledged non-crypto holding. Jordan's
unused securities line does not veto a modeled sale.

## HTTP

`POST /api/liquidation` requires the demo cookie.

Request:

```json
{
  "netCashNeedCents": 4000000,
  "cashNeededOn": "2026-12-23",
  "objective": "lowest_modeled_cost",
  "expectedSnapshotVersion": 1,
  "restrictions": [{ "holdingId": "jordan-holding-a", "rule": "never_sell" }]
}
```

`401` when the cookie is missing. `400` for a bad body or an engine validation error. `409` when
`expectedSnapshotVersion` is stale. The handler does not answer `502` for this offline analysis,
because it does not call a provider. Saved policies are included only when
`LIQUIDITY_ENABLE_ASSET_POLICIES` is not `false`. The `restrictions` array in the body is an
analysis filter, not a saved policy.

The response includes `simulated: true`, `priceProvenance: "fixture"`, `marketDataStatus`, the
candidates, exclusions, warnings, holding summaries, the funding deadline, and the assumptions that
were used. `marketHistory` reports `provenance` (`live` or `fixture`), `fallbackReason`, `feed`,
`status` (`live`, `stale`, or `scenario`), and per symbol the bar count, observation time, and
annualized volatility. It does not include the API keys or the raw bars. `priceProvenance` stays
`fixture` because the sale mark is still the holding's unit price.

Tax rates are the funding engine's 15% long-term and 22% short-term illustrations. State rate is 0.
Loss offset is false. Fixed fee and spread are 0. Those zeros are disclosed. They are not a broker
quote.

When the Alpaca gate is open, the handler reads daily bars for the session's holdings and passes the
cent closes into the ranker. Equity and ETF volatility uses `sqrt(252)`. Crypto uses `sqrt(365)`. A
closed gate, a missing key, a timeout, an HTTP error, or an empty symbol leaves that symbol on the
fixture path and does not label it Alpaca. A failed refresh after a good read reuses the session
cache and marks it `stale`. Alex's `allowSales: false` path does not call Alpaca.

`allowSales: false` returns no candidates and `SALES_NOT_ALLOWED`. Alex's policy takes that path.

## Screen

The comparison is a section inside Capital Studio on `/demo`. There is no fourth page. The presenter
steps are unchanged. The panel is under the existing strategy comparison, so the $1,873.97 cost and
the HELOC line stay where they were.

Three buttons show the three objectives. If the first feasible bundle is the same id for every
objective, the panel says the inputs do not support a different alternative. Checkboxes send
`never_sell` for that request only. The copy says they are not a saved policy. Badges say "Scenario
valuation" or "Volatility unavailable". The panel does not say that assets were sold.

## Tests

`tests/unit/liquidation.test.ts` loads `data/testing/portfolio-policy-fixtures.json`.

| Id  | What it locks                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| P11 | Lowest-tax and lower-HHI objectives return different bundles, with the cost ordering and the concentration ordering both true.                    |
| P13 | Gross that is eaten by tax and fees leaves a shortfall and is not marked funded.                                                                  |
| P14 | Missing basis and 10 closes leave tax, net, balanced score, and volatility null.                                                                  |
| P15 | An unknown pledge is excluded. A known pledge cannot be sold. A market drop that breaks the line rejects the bundle and reports the new capacity. |
| P16 | Friday T+1 settles Monday and is rejected when cash is needed Friday. The same sale is feasible when the deadline is that Monday.                 |
| P17 | The same closes annualize with `sqrt(252)` and `sqrt(365)`. The combined book is withheld.                                                        |
| P18 | A loss has 0 tax cash while offset is off, and turning offset on does not raise the tax.                                                          |

`tests/unit/providers/alpacaMarket.test.ts` mocks `fetch`. P12 locks a closed gate, a missing key,
HTTP 429 and other 4xx/5xx responses, a timeout, and an empty book: `provenance` is `fixture`,
`source` is `scenario`, and the mocked body is not copied. P20 locks a live read followed by a
failure: the cached bars stay `source: "alpaca"` with `status: "stale"`, and a symbol Alpaca never
returned stays `scenario`.
