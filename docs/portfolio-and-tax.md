# Portfolio breakdown and illustrative tax

The demo shows the investable book and the tax on simulated sales. Both come from the finance
engine. Claude and CREAO do not price them.

## What the screen shows

`POST /api/portfolio` rebuilds the open session with the same knobs Capital Studio sends: purchase
amount, horizon, repayment months, reserve floors, and the 25% stress flag. It does not store a
plan.

The book includes checking and savings balances and each holding's lots. Property equity is left
out. Weights are integer basis points and sum to 10,000 when the book is positive. A holding
observation whose origin is `public_market_data` is labeled live Alpaca. Every other origin is the
scenario seed. Cash is labeled sellable because it is transferred, not sold as a tax lot.
`never_sell` and other saved restrictions, and `allowSales: false`, stay restricted or never-sell.

`components/demo/portfolio/TaxSummary.tsx` is presentational. A server builds an
`IllustrativeTaxSummary` with `summarizeIllustrativeTax`, `summarizeFundingPlanSales`, or
`summarizeModeledSale` and passes the JSON through. The component does not import `lib/finance`.

## How illustrative tax is computed

Rates and the holding-period threshold are `DEFAULT_COST_ASSUMPTIONS` in
`lib/finance/assumptions.ts`. Today that is short-term 22%, long-term 15%, and long-term only after
more than 365 calendar days. Day 365 is still short-term. The FAQ reads those constants at render
through `app/illustrativeTaxCopy.ts`. It does not hard-code the percents.

`estimateCashCost` taxes short-term and long-term gains in separate buckets. A loss offsets gains
only inside its own bucket. A negative bucket is $0. It is not a refund, and it does not offset the
other bucket. State tax is 0. The illustration ignores wash sales and the person's bracket. The
label is "Illustrative federal estimate, not tax advice."

Funding plans use that within-bucket offset. `summarizeFundingPlanSales` returns null when the plan
does not sell. Its tax is the same component as `costBreakdown.capital_gains_tax`. That component is
already inside `estimatedCostCents`. The tax-drag row repeats it. It is not a second charge.
After-tax net cash is proceeds minus fees minus tax, which is a different figure.

The modeled sale comparison (`POST /api/liquidation`) keeps loss offset off, matching that route.
Each shown candidate includes a `taxSummary` from `summarizeModeledSale`.

## What sizes the sale

`optimizeFunding` fills a sale with gross proceeds. Tax is a cost line. It is not subtracted from
the funded gap. Changing that would move Jordan's published costs, so this change does not. The
portfolio response sets `optimizerFundsNetOfTax` to false.

`rankLiquidationCandidates` does size quantity so after-tax net covers the cash need, when tax is
known. The portfolio response sets `saleComparisonFundsNetOfTax` to true. See decision 119.

## Waiting for long-term treatment

`nearLongTermInsights` publishes a sentence only when a lot is still short-term, the long-term date
is inside 90 calendar days, and the unrealized gain at the current mark is positive. The savings are
today's short-term tax minus today's long-term tax on a full sale at that mark. The mark is not a
forecast. Ninety days is a planning window, not a statute. Ishayu's seed lots were acquired in 2026
and are still short-term on 2026-10-24, and none of them reaches the one-year mark inside 90 days,
so the demo book does not show the sentence. The engine still computes it.

## Contract

No shared schema changed. `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. The helpers are additive
exports from `@/lib/finance`. See decision 120. The strategy explanation shows `TaxSummary` under a
`capital_gains_tax` or `illustrative_tax` line when the summary's tax equals that line. The
comparison schema is unchanged.
