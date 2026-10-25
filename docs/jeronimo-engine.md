# Jeronimo engine output

Measured from `analyzeFunding` on `lib/demo/jeronimo/fixture.ts` after the open-cycle due date in
decision 133. Amounts are integer cents. The purchase is a $2,400 group dinner for about 10 people
at BJ's Restaurant & Brewhouse, intended 2026-10-26. The card close is 2026-10-28, so the new charge
is payable 2026-11-18. The issued $380.00 statement is unchanged. Nothing in this file is a stored
plan.

`POST /api/analyze` with `{}` is the card column. `checkout: "debit"` is the debit column.
`POST /api/jeronimo/analyze` accepts the shell twist and echoes `requestId`. `marketShock: 0.2` is
the 20% haircut. `protectNvda: false` drops the never-sell rule. The server headline for the default
card run is: "This what-if depends on income that is not confirmed. It does not hold the reserves if
that income does not arrive. Nothing has moved."

## Card checkout, NVDA protected

Status `needs_approval`. Recommended id is the cash-and-tax-lot-sale candidate. Kind
`card_then_fund`. Cost **5915** = combined tax 5910 + forgone yield 5. Short-term and long-term legs
are null because the plan published one `capital_gains_tax` figure. Sells DROP and ORCH. Does not
sell NVDA. `US_EQUITY:NVDA` is in `policiesApplied`, and a one-unit probe is rejected with
`POLICY_ASSET_PROTECTED: US_EQUITY:NVDA is blocked by never_sell.`

| Action           |  Cents | Settles    |
| ---------------- | -----: | ---------- |
| checking_cash    |  25000 | 2026-10-24 |
| savings_transfer |  50000 | 2026-10-29 |
| sell DROP        |  15000 | 2026-10-29 |
| sell DROP        |   5500 | 2026-11-05 |
| sell DROP        |  19499 | 2026-11-13 |
| sell ORCH        | 138501 | 2026-11-13 |

The audit's pre-fix run settled the last two sales on 2026-12-15 because the charge was payable
2026-12-18. The cents of those sales are the same. The date moved with the due date. The cost did
not.

| Candidate             | Kind           | Feasible | Total cents | Sells            |
| --------------------- | -------------- | -------- | ----------: | ---------------- |
| cash-and-tax-lot-sale | card_then_fund | yes      |        5915 | DROP, ORCH       |
| sale-highest-tax-lot  | card_then_fund | yes      |       21150 | PEAK (tax 21145) |
| checking-then-savings | cash           | no       |        null | none             |

PEAK is not recommended. The comparison says its modeled cost is $211.50, which is $152.35 more than
$59.15. The cash row is short 178500 cents on the conditional lane. Its total is null and the reason
is the engine sentence "No modeled cash cost is shown because this candidate is not a complete
funding path." Checking-then-savings-protected and savings-then-checking had the same action
signature, so they are not repeated. No credit-line candidate exists. None is approved.

`timeline.withPlan` has 61 days. The new $2,400.00 statement marker is 2026-11-18.

## Other runs

| Case                                      | Status         | Recommended total | What changed                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | -------------- | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Card, NVDA policy off                     | needs_approval |                 5 | Sells DROP and NVDA 138501 on 2026-11-13. Tax 0. Both tax legs are 0 because that split matches the published tax. Forgone yield 5.                                                                                                                                                                                                                                                              |
| Debit on 2026-10-26                       | infeasible     |              null | Recommended id is null. `withPlan` is empty. The headline says no feasible strategy was found, the forecast is short $2,150.00, and lowest checking is -$1,950.00 against the $200.00 floor. It does not say funded. Sale rows exist and stay infeasible, because T+1 cannot settle on the debit date. The cash row that does not spend checking is one savings transfer of 50000 on 2026-10-27. |
| Paycheck expected 2026-11-27              | needs_approval |             13115 | The paycheck now arrives after the 2026-11-18 payment, so the plan sells more ORCH (258501 on 2026-11-13) and no longer depends on that income. Tax 13110. This is not the old "same 5915, dates only" result.                                                                                                                                                                                   |
| Checking floor 40000                      | needs_approval |              7115 | Tax 7110. Checking cash falls to 5000. DROP 35000 settles 2026-10-29. ORCH 158000 settles 2026-11-13.                                                                                                                                                                                                                                                                                            |
| Purchase 400000                           | needs_approval |             15515 | Tax 15510. ORCH on 2026-11-13 rises to 298501. The statement marker is 400000 on 2026-11-18.                                                                                                                                                                                                                                                                                                     |
| Market haircut 20% (`marketShockPct` -20) | needs_approval |              1899 | Tax 1894. The lab haircut is the stress path, not a second mark scale. DROP 11499 and ORCH 146501 settle 2026-11-13.                                                                                                                                                                                                                                                                             |

A `-15` percent shock is not a lab step. It scales the marks once and leaves stress at 0. That run
recommends 3080, tax 3075, which is different from the 20% haircut.
