# Finance engine

Pure TypeScript planner for Liquidity. The same snapshot always produces the same `FundingDecision`.
Money is integer cents. Rates are decimals (`0.095` is 9.5%). Scenario dates are `YYYY-MM-DD`. The
engine does not read the clock, the network, the filesystem, or `alex.expected.json`.

Import the public surface from `@/lib/finance`. Server handlers and tests may call it. The browser
UI must not.

## Purity

- No `Date.now`, no `Math.random`, no I/O.
- Pass `asOfDate` and, when you care about the plan timestamp, `createdAt`. If `createdAt` is
  omitted it becomes `${asOfDate}T00:00:00.000Z`.
- `forecastHash` ignores `createdAt`. It changes when accounts, obligations, inflows, policy,
  holdings, or the stress ratio change.
- ESLint allows imports from `@/lib/contracts` and from other files in this folder only.

## Public API

| Function                        | Signature                                                                                          | Returns                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `optimizeFunding`               | `(input: OptimizeInput) => FundingDecision`                                                        | Ranked plan, every candidate, the forecast, and exclusions.                                                                 |
| `evaluateScenarioImpact`        | `(snapshot, proposedChanges, policy, asOfDate) => ScenarioImpact`                                  | Read-only baseline, unfunded, and optimized lanes. See `docs/scenario-evaluator.md`.                                        |
| `toPurchaseImpactResult`        | `(impact, requestId) => PurchaseImpactResult`                                                      | Maps one purchase preview into the extension payload. Does not project or write. `requestId` is not hashed.                 |
| `buildFundingAnalysis`          | `(input) => FundingAnalysis`                                                                       | One card or debit checkout. Ranks the shared purchase draft. Does not write.                                                |
| `analyzeFunding`                | `(snapshot, policy, purchase, overrides?, checkout?, cardAccountId?) => FundingAnalysisReport`     | Applies price, paycheck, floor, protection, and market overrides, then `buildFundingAnalysis`. Returns the server headline. |
| `projectDailyBalances`          | `(input: ProjectionInput) => DailyForecast[]`                                                      | One row per day from `asOfDate` through `asOfDate + horizonDays`, inclusive. A 60-day horizon is 61 rows.                   |
| `evaluateFeasibility`           | `(plan, snapshot, policy) => FeasibilityResult`                                                    | `feasible`, `protectedFeasible`, reasons, and `uncoveredCents`.                                                             |
| `enumerateFundingSources`       | `(input: ProjectionInput) => FundingSourceSet`                                                     | Usable sources and the instruments that were refused, with a sentence each.                                                 |
| `estimateCashCost`              | `(actions, horizonDays, context?) => CostBreakdown`                                                | Forgone yield, loan interest, illustrative tax, and card interest. `totalCents` is null when `context.infeasible` is set.   |
| `summarizeIllustrativeTax`      | `(lots, options, openLots?, tradeDate?) => IllustrativeTaxSummary`                                 | Gross, basis, holding-period tax, and after-tax net. Tax is null when basis is missing. See `docs/portfolio-and-tax.md`.    |
| `summarizeFundingPlanSales`     | `(snapshot, plan) => IllustrativeTaxSummary \| null`                                               | Sale tax for one funding candidate. Null when the plan does not sell. Does not resize the sale.                             |
| `summarizeModeledSale`          | `(input) => IllustrativeTaxSummary`                                                                | Sale tax for one liquidation bundle. Uses the ranker's per-leg tax when loss offset is off.                                 |
| `buildPortfolioBreakdown`       | `(input) => PortfolioBreakdown`                                                                    | Allocation, lot periods, policy, and concentration. Property is omitted.                                                    |
| `planSpecificLotSale`           | `(lot, quantity, unitPriceCents) => LotSale`                                                       | Proceeds, allocated basis, and gain. Throws `insufficient_lot` instead of clamping.                                         |
| `rankLiquidationCandidates`     | `(input) => LiquidationRanking`                                                                    | At most 25 modeled sale bundles for one objective. Does not place an order. See `docs/liquidation.md`.                      |
| `quantityForProceeds`           | `(unitPriceCents, targetProceedsCents, maxQuantity) => string`                                     | Largest quantity whose proceeds do not exceed the target.                                                                   |
| `quoteExistingDraw`             | `(facility, principal, rate, days, marketDrop, collateral?, marksAlreadyStressed?) => BorrowQuote` | Interest and stressed capacity. Throws `over_limit` instead of clamping.                                                    |
| `estimatePropertyValue`         | `(property) => Valuation`                                                                          | Estimate and equity. A missing scenario estimate stays null. The purchase price is not substituted.                         |
| `explanationFacts`              | `(decision, context?) => string[]`                                                                 | Sentences and machine tokens (`net_savings_contribution_cents=151900`).                                                     |
| `buildBaseline`                 | `(baseline, snapshot, obligationIds) => FundingPlan`                                               | `checking_only`, `checking_then_savings`, or `fixed_due_date`.                                                              |
| `assessSafeToSpend`             | `(input: OptimizeInput) => SafeToSpendAssessment`                                                  | Largest immediate checking spend that still clears confirmed bills from confirmed cash.                                     |
| `getEffectiveAssetRestrictions` | `(snapshot, policies) => EffectiveAssetRestrictions`                                               | Merged cap per holding. Most restrictive rule wins. Empty policies leave every holding unrestricted.                        |
| `validateSaleLegs`              | `(legs, holdings, policies) => SaleLegValidation`                                                  | Hard failures use `POLICY_ASSET_PROTECTED`, `POLICY_MIN_HOLDING`, or `POLICY_AMBIGUOUS_ASSET`. Empty input is `ok`.         |
| `allocateCents`                 | `(total, weights) => Cents[]`                                                                      | Largest-remainder split. Parts sum to `total`.                                                                              |
| `simpleInterestCents`           | `(principal, annualRate, days) => Cents`                                                           | `principal × rate × days / 365`, half away from zero.                                                                       |
| `forgoneYieldCents`             | `(principal, apy, days) => Cents`                                                                  | `principal × ((1+apy)^(days/365) − 1)`, one float round, pre-tax.                                                           |
| `isBusinessDay`                 | `(date) => boolean`                                                                                | Weekends and observed US federal bank holidays are false.                                                                   |
| `businessDaysBefore`            | `(date, count) => IsoDate`                                                                         | Walks backward. `businessDaysBefore(2026-11-02, 2)` is `2026-10-29`.                                                        |
| `addBusinessDays`               | `(date, count) => IsoDate`                                                                         | Walks forward.                                                                                                              |

`OptimizeInput` extends `ProjectionInput` with `obligationIds`, an optional purchase or floor
`override`, optional `stressMarketDrop`, and optional `createdAt`. `ProjectionInput` carries the
accounts, obligations, inflows, policy, transactions, and optional holdings, properties,
hypothetical facilities, planned actions, explained lane, and payment-date overrides. Those extra
fields are finance-local. They are not a second money type and they are not a contract change.

`FeasibilityResult.protectedFeasible` is also local. The contract status is derived from it:

| Lanes                                  | Policy                            | Status           |
| -------------------------------------- | --------------------------------- | ---------------- |
| Conditional short                      | —                                 | `infeasible`     |
| Conditional clears, protected does not | —                                 | `conditional`    |
| Both clear                             | `requireApprovalForEveryTransfer` | `needs_approval` |
| Both clear                             | approval not required             | `ready`          |

The engine never returns `executed`.

## Algorithm

`optimizeFunding` does this, in order.

1. **Reject a bad ledger.** Duplicate transaction ids, a leg that is not an integer number of cents,
   or a transfer whose legs do not sum to zero throw `FinanceError` before any forecast row exists.
   Transactions booked on or before `asOfDate` are already inside the opening balances and are
   ignored. A future `card_payment` whose leg hits the same card as an unpaid
   `credit_card_statement` obligation is skipped, so the statement is not also an expense.
2. **Normalize.** Fill empty holdings, properties, and hypotheticals. Apply floor and purchase
   overrides to this run only. Default the stress ratio to 0 and the repayment window to 6 months.
3. **Refuse missing checking.** If the checking balance is omitted, or its verification is `stale`
   or `unavailable`, return one infeasible plan, an empty forecast, `estimatedCostCents: null`, and
   the token `safe_to_spend_status=insufficient_verified_data`. Do not emit a zero that looks
   calculated. Stale holding marks are simply not sold.
4. **Enumerate at most 25 specs,** in a fixed order: checking then savings, the same plan with
   unverified inflows ignored, savings then checking, specific-lot sales ordered by estimated gain
   ratio, a crypto-inclusive sale when crypto lots exist, an existing line, a line plus cash, a
   hybrid that sells half of the post-savings remainder and draws the rest, and an early revolving
   card payment when a selected card has `gracePeriodAssumed === false` and an APR. Specs the policy
   cannot run are skipped. Identical action signatures are deduped. The list is the best candidate
   among those enumerated, not a claim of global optimality.
5. **Find gaps on the unfunded lane.** Simulate checking with no new plan. A gap is an increase in
   the peak of `max(0, floor − checking trough)`. An inflow that arrives later does not erase an
   earlier gap. Settlement must land strictly before the gap date: the last eligible settlement is
   the previous business day.
6. **Fill each gap** from the spec's sources, in order. Savings settle one business day after
   initiation. The earliest initiation on Saturday 2026-10-24 is Monday 2026-10-26, so the earliest
   savings settlement is Tuesday 2026-10-27. Sales and credit draws use the same one-business-day
   lag (T+1). A shortfall dated before that settlement cannot be prevented. Those cents are moved
   onto the first date cash can arrive, so the reserve is repaired as soon as a transfer can post.
   The early days stay under the floor, the plan stays infeasible, and a later transfer is not
   described as having funded the bill. Identical action signatures are kept once.
7. **Price the candidate.** Forgone pre-tax savings yield, illustrative capital-gains tax, simple
   loan interest over `repaymentMonths × 30` days, and revolving card interest from `asOfDate` until
   the payment date. An infeasible candidate stores the components but sets `estimatedCostCents` to
   null.
8. **Rank.** Full coverage first, then lowest modeled cash cost, then lower risk category, then
   fewer actions, then the lexical plan id. This is `FUNDING_RANKING_POLICY`.
9. **Project the winner on both lanes.** `checkingClosingCents` and `policyBreaches` follow the
   explained lane: protected when that lane also clears, otherwise conditional. A protected
   shortfall on a conditional plan is an event string, not a `policyBreach`, so the chosen plan's
   breach list stays empty.
10. **Explain.** Every action, exclusion, binding gap, cost component, and risk flag becomes a
    sentence. Machine tokens use `name=cents` so a later narrator can quote them without
    recomputing.

### Intra-day order

Inflows (priority 10), plan settlements (20), future transactions (25 plus `eventPriority`),
obligation payments (30). A safe-to-spend probe is an extra outflow at priority 5 on the as-of date.
Same-day settlement happens before the payment it funds.

### Checking cash is not a transfer

`checking_cash` records the surplus the plan consumes. It does not move the simulator, because that
cash is already in the opening balance. Its amount is

`min(surplus above the floor, max(0, obligations − inflows on or before the last payment − external actions))`.

For a fully funded plan, the sum of every action plus the inflows that lane counted equals the
selected obligations.

### Business days

Weekends are not business days. Observed US federal holidays use the Saturday-to-Friday and
Sunday-to-Monday rule: New Year's Day, MLK Day, Presidents Day, Memorial Day, Juneteenth,
Independence Day, Labor Day, Columbus Day, Veterans Day, Thanksgiving, and Christmas, including an
observed New Year that falls on December 31. Columbus Day 2026 is 2026-10-12. Veterans Day 2026 is
2026-11-11. Thanksgiving 2026 is 2026-11-26.

## Worked example: Alex

As of Saturday 2026-10-24. Checking $1,800, floor $1,000. Savings $6,000, floor $2,000, APY 3.75%.
Obligations: rent $1,425 on Monday 2026-11-02, utilities $84 on 2026-11-04, card statement $3,000 on
2026-11-05. Unverified paycheck $2,190 on Friday 2026-10-30, and another on 2026-11-13 that is not
part of the funding identity. Buffer is 2 business days. Sales and borrowing are off. The card has
an assumed grace period, so card interest is not invented.

Buffered payment dates: rent 2026-10-29, utilities 2026-11-02, card 2026-11-03.

**On-time lane, paycheck counted.** Before any transfer, checking is $1,800. Rent on October 29
takes it to $375, which is $625 under the $1,000 floor. That $625 must settle on 2026-10-28
(initiated 2026-10-27, one business day earlier, and strictly before October 29). The paycheck on
October 30 restores checking. The card on November 3 then opens a second gap of $894. That transfer
settles on 2026-11-02 (initiated 2026-10-30). Net savings: `62500 + 89400 = 151900` cents, which is
**$1,519**. Checking cash used is $800. Together with the $2,190 paycheck that is
`80000 + 151900 + 219000 = 450900`, the obligation total. The plan is `conditional` because the
protected lane, which ignores the paycheck, would still breach. Forgone pre-tax yield on those two
short transfers is 15 cents. The chosen forecast has no `policyBreaches`. Safe to spend, computed by
binary search on confirmed cash only, is **$291.00** (`29100` cents): the $4,000 of savings above
the floor minus the $3,709 the protected lane needs.

**Paycheck delayed eight calendar days to Saturday 2026-11-07.** The October 30 inflow no longer
arrives before the card. The gaps are $625 before October 29, then $84 before the utilities, then
$3,000 before the card: `62500 + 8400 + 300000 = 370900` cents, which is **$3,709**. Both lanes
clear, because the delayed paycheck is after the bills, so the status is `needs_approval` rather
than `conditional`. At the horizon, explained checking is the $1,000 floor and savings is
`600000 − 370900 = 229100` cents ($2,291). The November 13 paycheck is visible only on the
conditional lane ($5,380 checking) and is not part of the identity.

The November 13 paycheck and the $1,519 / $3,709 totals are not constants in the optimizer. They
fall out of the gap walk above.

## Jordan's strategy costs

There is no cost oracle. These are the numbers `optimizeFunding` returns for the committed Jordan
seed, repayment window 6 × 30 = 180 days, trade date 2026-12-17, settlement 2026-12-18 (the Friday
before the Monday 2026-12-21 buffer on the Wednesday 2026-12-23 purchase).

External need at the real floor is $38,000. Checking surplus of $2,000 is a `checking_cash` action,
so the actions sum to the $40,000 purchase. Savings above the floor contribute $3,000 and have no
APY, so forgone yield is not priced.

| Candidate                                   |         Modeled cost | What the cents are                                                                 |
| ------------------------------------------- | -------------------: | ---------------------------------------------------------------------------------- |
| Cash + crypto + partial lot B (chosen)      |    $170.00 (`17000`) | 15% tax on the gain in a $17,000 slice of lot B, after $18,000 of zero-gain crypto |
| Cash + specific lot B                       |    $350.00 (`35000`) | 15% tax on a $35,000 slice of lot B                                                |
| Hybrid: half the remainder sold, half drawn |    $994.86 (`99486`) | $819.86 interest on a $17,500 draw plus $175.00 tax                                |
| Cash + existing line                        | $1,639.73 (`163973`) | 9.5% simple interest on a $35,000 draw for 180 days                                |
| Existing line for the external $38,000      | $1,780.27 (`178027`) | 9.5% × $38,000 × 180/365                                                           |
| Highest-tax lot A                           | $1,875.00 (`187500`) | 15% tax on a $35,000 slice of lot A                                                |

Crypto wins on cost. Risk is the tie-break after cost, so `crypto_volatility` does not push the $170
plan behind the $350 securities-only plan. The securities-only plan is still in `candidates`. Under
a caller-supplied 25% mark haircut, lot B's stressed proceeds fall below its unstressed basis,
illustrative tax on that sale is $0, and the securities-only plan ranks first because it ties the
crypto plan on cost and has the lower risk category. The $38,000 line still clears the stressed
covenant: collateral $145,000 × 0.75 × 0.50 is about $54,375 of capacity. The hypothetical HELOC is
excluded with the disclosure `Not an existing facility—requires application`. Property equity stays
$400,000 of wealth (`estimatePropertyValue`) and is not an action.

### Assumptions behind those cents

- Long-term gains are taxed at 15% and short-term gains at 22%, in separate buckets. A lot is
  long-term when the trade date is more than 365 calendar days after `acquiredOn`. Both of Jordan's
  lots qualify. This is an illustration, not a tax opinion. Assumption ids:
  `illustrative-ltcg-15pct`, `illustrative-stcg-22pct`.
- A loss offsets gains only inside its own bucket. A negative bucket contributes $0. It is not a
  cash refund. Id: `capital-loss-does-not-create-a-refund`.
- Basis for a partial sale is `remainingBasis × quantity / lotQuantity`, half away from zero. A full
  sale returns the entire remaining basis so rounding cannot invent a gain.
- Loan interest is `principal × 0.095 × 180 / 365` via parts-per-million integer arithmetic, half
  away from zero. The 180 days are the repayment comparison, not the 60-day forecast. Id:
  `repayment-30-day-months`.
- Forgone savings yield is pre-tax. A savings account with no APY contributes no yield line and does
  not get an invented 3.75%. Id: `savings-yield-pretax`.
- Every secured line is stressed at `max(0.25, stressMarketDrop)` even when the caller did not pass
  a stress. Capacity is `floor(maxLtv × stressed collateral)`. Collateral is the sum of eligible
  holding marks minus the unstressed market value already sold in that same candidate, then haircut.
  Two lines that list the same accounts share one pool (T10: $100,000 × 0.75 × 0.50 = $37,500, not
  $80,000). Crypto is ineligible collateral. Id: `crypto-not-approved-collateral`.
- Sales and non-executable draws are `scenarioOnly`. Checking cash is not.

## Safe to spend

Binary search the largest as-of checking outflow such that a protected plan, using only confirmed
savings above the savings floor, still has no floor breach. Sales and estimated lines are off. If
checking is missing, stale, or unavailable, `amountCents` is null.

## Liquidation comparison

`rankLiquidationCandidates` builds at most 25 modeled sale bundles for one objective: lowest
immediate cash cost, lower post-sale HHI, or the documented balanced weights. It takes the
`EffectiveAssetRestrictions` object from `getEffectiveAssetRestrictions` and does not merge policies
itself. Caps go through `applyHoldingCaps`. Chosen legs go through `validateSaleLegs`. It does not
place an order and it does not change `optimizeFunding`. The design, formulas, settlement rule,
pledge rule, and removal steps are in `docs/liquidation.md`.

Prices are caller-supplied. This phase accepts fixture provenance only. Loss offset defaults off: a
modeled loss adds no tax credit. Equity settlement is T+1 business days. Crypto uses its own
calendar lag. HHI is the sum of squared positive marks. Volatility annualizes with `sqrt(252)` for
stocks, ETFs, and bonds, and `sqrt(365)` for crypto. A mixed book does not publish a combined
volatility.

## How to add a funding source

1. Prefer an existing `FundingKind`. A new kind is a contract change: keep it minimal, put it in a
   commit titled `contract:`, and update the fixtures in that same commit.
2. Teach `listSellableLots` or `listDrawableLines` to recognize the source, including the policy
   flag that turns it off.
3. Add one spec in `strategySpecs` (`lib/finance/schedule.ts`). Keep the list ordered and under 25.
4. Fill gaps in a small function next to `fillSavings`, `fillSales`, and `fillLines`. If the source
   cannot settle before the gap, leave the gap and push a note. Do not clamp a lot or a credit
   limit.
5. If the source has a price, add a leg type and a component key in `estimateCashCost`. Stamp an
   assumption id from `ASSUMPTION_IDS`.
6. Add the exclusion sentence in `enumerateFundingSources` for the case the policy refuses.
7. Add a numeric persona under `data/testing/` and a unit test that asserts the cost and the reason,
   not a hardcoded plan id.

## How to add a constraint

1. A permission (no sales, no borrowing, no hypotheticals, buffer required) is a hard failure in
   `evaluateFeasibility`. The candidate stays in the list with status `infeasible` and a null
   headline cost.
2. A cash constraint (a floor, a settlement lag, a collateral cap) belongs in the simulator or in
   the filler that refuses a late or oversized action. The chosen plan's `policyBreaches` must stay
   empty. A breach means that plan should not have been selected.
3. Record the rule as an assumption id when a person needs to see it, and add a sentence in
   `explanationFacts` only if the existing notes do not already say it.
4. Cover it with an oracle-style test or one of T01–T12. Do not weaken a passing identity to make
   the new rule fit.

## Files

| File                                       | Role                                          |
| ------------------------------------------ | --------------------------------------------- |
| `optimizer.ts`                             | Enumerate, rank, project, explain.            |
| `schedule.ts`                              | Specs and the gap filler.                     |
| `simulate.ts`                              | Day walk, both lanes, gap detection.          |
| `feasibility.ts`                           | Hard failures and uncovered cents.            |
| `costs.ts`                                 | Yield, interest, tax, card interest.          |
| `positions.ts`                             | Sellable lots and drawable lines.             |
| `assetPolicyRules.ts`                      | Effective caps and sale-leg checks.           |
| `strategies.ts`                            | Source list and exclusion sentences.          |
| `taxLots.ts`, `borrow.ts`, `valuation.ts`  | Lot sales, line quotes, property values.      |
| `liquidation.ts`                           | Lot bundles, settlement, three objectives.    |
| `portfolioRisk.ts`                         | Herfindahl index on positive marks.           |
| `marketMetrics.ts`                         | Annualized volatility from supplied closes.   |
| `safeSpend.ts`                             | Protected-lane spend search.                  |
| `baselines.ts`                             | The three naive plans the benchmark compares. |
| `explain.ts`                               | Facts a narrator can quote.                   |
| `money.ts`, `dates.ts`, `decimal.ts`       | Cents, business days, 8-decimal quantities.   |
| `assumptions.ts`                           | Rates and lags the seeds do not contain.      |
| `snapshot.ts`, `hash.ts`, `fingerprint.ts` | Normalization, canonical JSON, FNV-1a.        |
| `scenarioImpact.ts`                        | Dry-run baseline versus a draft change.       |

Shared savings floors apply to the sum of savings balances. Partial overlap of collateral account
lists is treated as two pools; identical lists share one. Multiple checking accounts use the lowest
id that is included in the forecast.
