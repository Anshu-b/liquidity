# Jeronimo redesign — audit and plan

Status: plan only. Product behavior is unchanged. Contracts and the fixture landed in #25
(`lib/contracts/fundingAnalysis.ts`, `lib/demo/jeronimo/fixture.ts`), on `main` at `f9b0758`. This
document is the brief for E, U, F, X, and C. Engine fixes belong to E. Amounts below are integer
cents from `optimizeFunding` / `evaluateScenarioImpact`.

Import the freeze directly. It is not on the `@/lib/contracts` barrel.

```ts
import { fundingAnalysisSchema, type FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import {
  jeronimoPersona,
  jeronimoNvdaPolicy,
  jeronimoCardPurchase,
  jeronimoDebitPurchase,
} from "@/lib/demo/jeronimo/fixture";
```

`DEMO_PERSONA_IDS` stays `alex` | `jordan`. Do not pass `jeronimo` to session create.

Reproduction: `pnpm exec vitest run tests/unit/jeronimo.plan.test.ts`. The Alex test locks today's
defective copy on purpose. The UI PR inverts the heading assertion.

## A. Current-state audit

### What produces `/demo`

| Step         | File                                                        | Role                                                                      |
| ------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| Route        | `app/demo/page.tsx`                                         | Server-loads Alex and Jordan into `DemoApp`. No provider call.            |
| Client root  | `components/demo/DemoApp.tsx`                               | `useLiveDemo` opens a session and renders `DemoShell`.                    |
| Session      | `components/demo/state/useLiveDemo.ts`                      | Plan POST, scenario inject, recovery poll. Chrome flags are not balances. |
| Plan         | `app/api/_lib/planning.ts` `recomputePlan`                  | `optimizeFunding`, then `version = scenarioEvents.length + 1`.            |
| Screen model | `components/demo/view-model/fromEngine.ts` `buildAutopilot` | Live copy for the Alex dashboard.                                         |
| Layout       | `components/demo/AutopilotSection.tsx`                      | Renders every default block.                                              |
| Engine       | `lib/finance/optimizer.ts` `optimizeFunding`                | Specs from `strategySpecs`. Cost from `estimateCashCost`.                 |

Default Autopilot order: emergency note, payroll banner, header, `AccountGrid`, `ScenarioLab` or
`CashForecast` plus `AgentPanel`, `ObligationsPanel`, recommendation, `FundingStack`, `PlanCard`,
`StrategyComparison`, `StrategyExplanation`. `DemoShell` adds the persona switcher, four tabs,
integration sidebar, provenance chip, and extension connect. `eyebrowClass` in
`components/demo/chrome.ts` is `uppercase`, so `Plan v2 · infeasible` paints as PLAN V2 ·
INFEASIBLE.

### (i) Confirmed defects

**1. Success copy is not gated on feasibility.** `buildAutopilot` picks the heading from
`chrome.payrollDelayed` only. When that flag is false the heading is always
`The engine funded the bills from checking and savings.` The kicker is
`Plan v${version} · ${plan.status}`. Approval is disabled when status is `infeasible`, with reason
`The engine marked this plan infeasible.`

`useLiveDemo.runScenario` (unexpected expense, keyboard `e`) injects `emergency_expense` and does
not set `payrollDelayed`. Only `delayPayroll` sets it. One stored event stamps version 2.

The expense is `EMERGENCY_EXPENSE_CENTS` ($1,200) due on the as-of date. Characterization test
output:

```json
{
  "heading": "The engine funded the bills from checking and savings.",
  "kicker": "Plan v2 · infeasible",
  "planLabel": "Funding plan v2 · infeasible",
  "version": 2,
  "status": "infeasible",
  "lowestCheckingCents": 60000,
  "floorDetail": "Floor $1,000.00.",
  "minProtectedCents": -159000,
  "strategies": [
    {
      "title": "Checking and savings",
      "costCents": null,
      "note": "The engine left estimatedCostCents null."
    },
    {
      "title": "Checking and savings",
      "costCents": null,
      "note": "The engine left estimatedCostCents null."
    },
    {
      "title": "Checking and savings",
      "costCents": null,
      "note": "The engine left estimatedCostCents null."
    }
  ],
  "approveDisabled": true,
  "disabledReason": "The engine marked this plan infeasible."
}
```

That is the screenshot. Lowest checking is $600.00 against the $1,000.00 floor. The sampled
protected lane bottoms at -$1,590.00. Three cards, one title, null costs.

Causes:

- The heading does not read `plan.status`. The unstressed baseline is `conditional` and uses the
  same sentence. Its kicker is `Plan v1 · conditional`. Its protected horizon is -$1,190.00. The
  screenshot pair $600 / -$1,590 / v2 infeasible is the expense, not the baseline and not the 8-day
  payroll delay.
- Settlement. As-of is Saturday 2026-10-24. The $1,200 posts that day. Checking opens at $1,800, so
  the close is $600. Transfer lag is one business day. Nothing settles before that close. First
  breach: `checking_floor:2026-10-24:pay-scenario-emergency-expense`. The infeasible status is
  correct. Do not paper over it.
- Infeasible candidates still contain later savings transfers. The UI can show those dollars beside
  a null cost.
- `estimateCashCost` nulls `totalCents` when `infeasible` is set, even if `forgone_savings_yield` is
  23 or 42 cents. The card note is `The engine left estimatedCostCents null.`
- `strategyTitle` returns `Checking and savings` for every id containing `checking`. Alex with sales
  off only gets `checking-then-savings`, `checking-then-savings-protected`, and
  `savings-then-checking`. Two of the three emergency candidates share actions. The protected one
  transfers more. The titles match anyway.

**2. Safe-to-spend badge is hardcoded.** `AgentPanel.tsx` always renders `Not computed` beside
`CountUpMoney`, including when the plan fact is `safe_to_spend_cents=29100`.

**3. Live chart caption says the points are fixtures.** `CashForecast.tsx` eyebrow is
`Fixture anchors` on the engine path.

**4. Card close date is ignored once any statement is unpaid.** `cardPayable` in
`lib/finance/scenarioImpact.ts` uses `statementCloseDate` only when no unpaid card statement exists.
Otherwise it uses `dueDate + 30`, estimated. Jeronimo's $2,400 purchase on 2026-10-26 is before
close 2026-10-28, and the payable date is still 2026-12-18. The issued $380 due 2026-11-18 stays
unchanged, which is right. The new charge is pushed an extra cycle. A 14-day paycheck delay
therefore does not change the cost. E may fix this inside `cardPayable` only. Alex's card has no
`statementCloseDate`, so the branch must keep the $1,519 and $3,709 identities.

An 8-day Alex payroll delay is not this screenshot. That plan v2 is `needs_approval`, and the
protected minimum sits on the $1,000 floor. Scenario Lab does not store a plan, so it cannot by
itself produce `Plan v2`. A lab delay of 8 or 14 days does drop the unfunded lane to -$2,709.00
while the stored header can still say funded. Related contradiction. Different numbers.

### (ii) UX concerns

Default Autopilot is the admin console the brief rejects: four balance cards, two forecast lanes,
safe-to-spend, CREAO, obligations, recommendation, funding actions, plan card, strategy cards,
explanation, scenario lab, integrations, provenance, a fictional badge per account. Default copy
includes `projectDailyBalances`, `estimatedCostCents`, `optimizeFunding`, and lane names. Alex does
not show tax lots, card-then-fund timing, or a protected holding. There is no single question.

### (iii) Unverified

- A live CREAO body was not captured on the expense path. `watchRecovery` starts after
  `runScenario`. `recoveryCreao` does not invent a completed run. Whether a stored proposal repeats
  the success headline was not replayed.
- No claim that this infeasible plan double-counts collateral. Alex's brokerage is
  `fundingEligible: false`.

## B. Ninety-second journey

One screen. Jeronimo. No section tabs.

1. Problem, 0–15s. "Jeronimo has $18,500 invested. So why can't he comfortably cover a $2,400 group
   dinner?" One control: "Find the smartest way to pay."
2. Analysis, 15–40s. Flows draw only after `FundingAnalysis` returns. Card checkout does not leave
   checking. Debit is rejected. NVDA is locked. DROP + ORCH costs less than PEAK. Cash-only is
   infeasible.
3. Recommendation. Status `needs_approval` because the engine status is `conditional`. Cost, the
   statement date, approval required. Nothing executes.
4. Twist. Turning the NVDA policy off is a counterfactual the engine already runs: cost falls to 5
   cents and the sale switches to NVDA. Floor, purchase size, and the 20% haircut change
   `totalCents`. Paycheck delay currently changes sale dates only. Say that, unless E's close-date
   fix changes a re-run.
5. Why. Three timeline lanes. Rejected rows keep `rejectionReasons`. Reset restores the fixture and
   stage 1.

## C. Architecture

`optimizeFunding` stays the only ranker. E adds `buildFundingAnalysis` in a new
`lib/finance/fundingAnalysis.ts`. It may call `evaluateScenarioImpact`, `optimizeFunding`,
`evaluateFeasibility`, and `compareStrategyCandidates`. It must not copy their arithmetic. Return
type is `FundingAnalysis`.

Status map: engine `ready` to `feasible`; `needs_approval` or `conditional` to `needs_approval`;
`infeasible` to `infeasible`. `conditional` is not feasible. `recommendedCandidateId` is null when
nothing is feasible.

`kind`: `card_then_fund` when checkout is `card` and actions fund a later statement; `cash` for
checking/savings only; `liquidate` when the candidate sells and does not draw a line; `hybrid` only
if sale and an approved line are both in the actions; `credit_line` only for `existing_credit_line`.
The card account stays `fundingEligible: false`. A card purchase is not a draw.

Leave `shortTermTaxCents` and `longTermTaxCents` null when the plan only has combined
`capital_gains_tax`. Set `combinedTaxCents` to that figure. Do not invent the split. A null
`totalCents` requires `totalUnavailableReason` taken from the engine sentence.

The purchase leg is `phase: "checkout"`. Every `FundingAction` is `phase: "later"`. Flow endpoints
must be node ids. NVDA's node is `locked` when `jeronimoNvdaPolicy` is applied.

`timeline.baseline` is the preview without the purchase. `withPurchase` is the disrupted lane.
`withPlan` is the optimized lane, and it is empty when `lanes.optimized` is null. Do not animate an
empty lane into a success.

`debug` holds `engineVersion` (`CONTRACT_SCHEMA_VERSION`) and raw ids. Consumer components do not
read it.

E serves this from the read-only analyze route, same session cookie as `/api/scenario-preview`. U,
F, and C call it. X uses that route or `POST /api/purchase-impact` fed by the same adapter. The
object is not stored. No Convex change. No schema-version bump.

## D. Jeronimo scenario

Fixture: `lib/demo/jeronimo/fixture.ts`. As-of 2026-10-24. Fictional.

| Item      | Amount                                                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Checking  | $450, floor $200                                                                                                        |
| Savings   | $600, floor $100, APY 0.0375                                                                                            |
| Brokerage | $18,500, funding eligible, execution off                                                                                |
| NVDA      | 35 shares at $200, basis $6,300, acquired 2024-06-03. `never_sell`                                                      |
| DROP      | 10 shares at $40, basis $560, acquired 2024-01-15. Long-term loss                                                       |
| ORCH      | 46 shares at $100, basis $2,760, acquired 2023-03-01. Larger long-term gain                                             |
| PEAK      | 26 shares at $250, basis $3,000, acquired 2026-08-03. Short-term gain                                                   |
| Card      | limit $5,000, current $900, statement $380 due 2026-11-18, close 2026-10-28, APR 0.2499, grace on, not a funding source |
| Bills     | rent $900 on 2026-11-03, phone $55 on 2026-11-10                                                                        |
| Paycheck  | $1,200 on 2026-11-13, unverified                                                                                        |
| Purchase  | BJ's Restaurant & Brewhouse, group dinner for about 10, $2,400, 2026-10-26                                              |

No securities line. Cash above the floors is $750. Borrowing candidates are absent because none are
approved.

**Attempt that failed.** A DROP lot of $1,000 market and $1,600 basis wiped illustrative tax on both
the NVDA slice and the ORCH slice. Protecting NVDA changed the ticker and left the cost at 5 cents
either way. DROP was cut to $400 market / $560 basis and that $600 of market value moved onto ORCH.
Protecting NVDA then changes the cost. That is the committed fixture.

### Card checkout, NVDA protected

`evaluateScenarioImpact` with `jeronimoCardPurchase`. Status `conditional`. Payable 2026-12-18.
Affordability `tradeoffs`. Cost **5915** = tax 5910 + forgone yield 5.

- checking_cash $250.00 settles 2026-10-24
- savings_transfer $500.00 settles 2026-10-29
- sell DROP $150.00 settles 2026-10-29
- sell DROP $55.00 settles 2026-11-05
- sell DROP $194.99 settles 2026-12-15
- sell ORCH $1,385.01 settles 2026-12-15

`optimizeFunding` with a $2,400 statement due 2026-12-18 returns:

| Candidate                         | Status      | Cost cents | Sells            |
| --------------------------------- | ----------- | ---------- | ---------------- |
| `cash-and-tax-lot-sale`           | conditional | 5915       | DROP, ORCH       |
| `sale-highest-tax-lot`            | conditional | 21150      | PEAK (tax 21145) |
| `checking-then-savings`           | infeasible  | null       | none             |
| `checking-then-savings-protected` | infeasible  | null       | none             |
| `savings-then-checking`           | infeasible  | null       | none             |

Cash candidates are short **178500** cents on the conditional lane. No `existing-line` or `hybrid`
id. The two feasible costs differ by 15235 cents. Do not hand-rank a different winner.

### Other runs

| Case                        | Status      | Cost cents | Change                                                                                                     |
| --------------------------- | ----------- | ---------- | ---------------------------------------------------------------------------------------------------------- |
| Card, NVDA policy off       | conditional | 5          | Sells DROP + NVDA $1,385.01 on 2026-12-15. Tax 0. Flag `loss_is_not_a_cash_refund`.                        |
| Debit 2026-10-26, policy on | infeasible  | null       | `not_safely_funded`. Only a $500 savings transfer on 2026-10-29. T+1 cannot settle on the debit date.      |
| Paycheck +14 days           | conditional | 5915       | Same total. $185.01 of ORCH moves to 2026-11-13. $1,200.00 of ORCH stays on 2026-12-15.                    |
| Checking floor $400         | conditional | 7115       | Tax 7110. Checking cash used falls to $50.                                                                 |
| Purchase $4,000             | conditional | 15515      | Tax 15510. ORCH on 2026-12-15 rises to $2,985.01.                                                          |
| Market haircut 0.20         | conditional | 1899       | Tax 1894. Flag `market_drop_stress`. Tax falls because the haircut shrinks the gain. More shares are sold. |

Checkout method is not an optimizer candidate. Card versus debit is two previews. There is no
modeled "sell shares at the register" path. Liquidation funds the later statement. The contract's
short-term and long-term tax legs stay null until gain legs are actually available. Do not split
5910 by guessing.

## E. Component map

Layer 1 is the only default view: one question, checking, portfolio, purchase, NVDA lock, the
recommendation, one other feasible candidate, one rejected candidate, one scenario control.

| Component                                                          | Layer     | Action                                                                            |
| ------------------------------------------------------------------ | --------- | --------------------------------------------------------------------------------- |
| New decision header                                                | 1         | Replaces the Autopilot header.                                                    |
| New `CapitalFlow` (`components/jeronimo/flow/`, agent F)           | 1         | Reads `nodes` and `flows`.                                                        |
| Recommendation card                                                | 1         | Keep approve and reject. Gate the title on `status`.                              |
| `StrategyComparison`                                               | 2         | Feed `candidates`. Drop shared titles and null-cost clones with the same actions. |
| `StrategyExplanation`                                              | 2         | Facts only.                                                                       |
| `FinancialTimeline`, `ScenarioLab`                                 | 2         | Lab stays a preview until the person applies it.                                  |
| `CashForecast`                                                     | hide      | Series move to the timeline. Fix the fixture caption if the component stays.      |
| `AccountGrid`, `ObligationsPanel`, `PlanCard`, `FundingStack`      | 2 or hide | Balances and bills become nodes and markers.                                      |
| `AgentPanel` safe-to-spend                                         | 2         | Bind the badge to the amount.                                                     |
| CREAO chip, `ActivityReplay`, `AuditTimeline`, `IntegrationStatus` | 3         | Recorded recovery fields only.                                                    |
| Sidebar, repeated fictional badges, provenance chip                | 3         | One fictional disclosure.                                                         |
| `PersonaSwitch`                                                    | overflow  | Alex and Jordan stay. Jeronimo is not a session id until a later contract.        |
| `CapitalStudioSection` and Jordan panels                           | 2         | C owns `components/capital-studio/**`. Do not delete Jordan.                      |

U owns `app/demo/**`, `components/jeronimo/shell/**`, `components/jeronimo/stages/**`,
`components/jeronimo/state/**`, and the Autopilot defect fixes. F owns
`components/jeronimo/flow/**`, `components/jeronimo/analysis/**`, `components/jeronimo/timeline/**`,
and `components/jeronimo/motion/**`. C owns `components/capital-studio/**`. U mounts F's exports
from the shell and does not edit F's trees.

## F. Parallel PRs

#25 is on `main` (`f9b0758`). Feature PRs branch from `main`. They do not edit
`lib/contracts/fundingAnalysis.ts` or `lib/demo/jeronimo/fixture.ts`.

| Agent | Owns                                                                                                                                                                                                                                                            | Must not touch                                                                                                                                                                                         | Done when                                                                                                                                                                                                                                                                                                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E     | `lib/finance/**`, including `lib/finance/fundingAnalysis.ts` and the optional `cardPayable` branch. The read-only analyze route. `tests/unit/fundingAnalysis.test.ts`                                                                                           | `app/demo/**`, `components/**`, `extension/**`, the fixture, Alex/Jordan JSON                                                                                                                          | Card analysis parses. Status `needs_approval`. Recommended cost 5915. PEAK costs 21150 and is not recommended. Cash rows are infeasible with a reason and a null total. Debit analysis is `infeasible` with a null recommended id. NVDA is in `policiesApplied` and not in the recommended sold keys. Alex $1,519 and $3,709 still pass. |
| U     | `app/demo/**`. `components/jeronimo/shell/**`, `components/jeronimo/stages/**`, `components/jeronimo/state/**`. Autopilot defect fixes in `components/demo/DemoApp.tsx`, `components/demo/AutopilotSection.tsx`, and `components/demo/view-model/fromEngine.ts` | `lib/finance/**`, `extension/**`, `components/jeronimo/flow/**`, `components/jeronimo/analysis/**`, `components/jeronimo/timeline/**`, `components/jeronimo/motion/**`, `components/capital-studio/**` | The Alex expense shows a not-funded headline. This characterization assertion is updated only in U's PR. Default view is one question and one action. No strategy triplicate. No integration sidebar.                                                                                                                                    |
| F     | `components/jeronimo/flow/**`, `components/jeronimo/analysis/**`, `components/jeronimo/timeline/**`, `components/jeronimo/motion/**`                                                                                                                            | `app/demo/**`, `components/jeronimo/shell/**`, `components/jeronimo/stages/**`, `components/jeronimo/state/**`, the Autopilot files above, `lib/finance/**`, `components/capital-studio/**`            | Stages accept `FundingAnalysis`. No hardcoded 5915 inside a component. Empty `withPlan` does not play a success transition.                                                                                                                                                                                                              |
| X     | `extension/**`                                                                                                                                                                                                                                                  | `app/demo/**`, `components/jeronimo/**`, `components/capital-studio/**`, finance math                                                                                                                  | BJ's popup matches dashboard `purchaseAmountCents`, payable date, and recommended cost. Read-only.                                                                                                                                                                                                                                       |
| C     | `components/capital-studio/**`. Move `components/demo/CapitalStudioSection.tsx` into that tree                                                                                                                                                                  | `lib/finance/**`, `app/demo/**`, `components/jeronimo/**`, `extension/**`                                                                                                                              | Jordan's studio still renders. A purchase story on that surface reads `FundingAnalysis`. No second cents path.                                                                                                                                                                                                                           |

U mounts F's exports from the shell. If F has not merged, U may render a plain recommendation from
`components/jeronimo/shell/` only. Do not both create `components/jeronimo/flow/CapitalFlow.tsx`. C
does not copy that component.

Order: E's analyze route, then U and F in either order. C runs in parallel with U and F. X follows
the route. U, F, and C can render against the schema and the logged test object before E merges.
They must switch to the analyze route before calling the work done.

Part 9: items 1–2 are U. Items 3–7 are E's payload plus U/F. Item 8 is the copy gate. Item 9 is F's
timeline. Item 10 is layer 3 on real recovery status. Item 11 is X. Items 12–13 are the existing
Alex and Jordan tests; C keeps Jordan. Items 14–15 are U's stage machine on a laptop width.

Highest risk: a sloppy `cardPayable` guard moves Alex. A copy gate that keys off the old heading
string hides a real failure. A stale `totalCents` animation shows the NVDA-off cost on the NVDA-on
plan. Abort on request id.

## G. Risks and cuts

- Cut the close-date change if Alex tests move. Ship 2026-12-18 as the estimated next cycle and say
  so. Paycheck delay then changes `flows[].date`, not the total. Do not fake a cost change.
- Do not add a securities line to manufacture `hybrid` or `credit_line`.
- Show `combinedTaxCents` until a real split exists.
- Keep CREAO off the 90s path. Layer 3 shows the real status. Do not block approval on it.
- If X is late, the popup may submit `jeronimoPurchase` by hand and must still call the shared
  route.
- Cut presenter mode before cutting the copy gate, the NVDA lock, or the empty-lane rule.
- `framer-motion` 12.23.24 is already the dependency (`package.json`, `docs/MOTION.md`,
  `components/motion/*` import `framer-motion`). Do not add a second motion package. Do not bump
  `motion-dom`. Durations stay in `MOTION`. Reduced motion snaps numbers and skips path draw. Never
  tween `infeasible` into `feasible`.
- If only E and U land, ship the gated copy, the two real candidates, and a static flow. Skip the
  market-drop choreography. Its cost falls, and that is easy to mis-stage.

## H. Motion language

Reuse `CountUpMoney`, `MorphFrame`, `StaggerList`, `StaggerItem`, `ThinkingTrail`, `ApproveBurst`,
and `Shake`. F owns SVG path draw under `components/jeronimo/flow/**` and stage motion under
`components/jeronimo/motion/**`, `analysis/**`, and `timeline/**`. U owns stage presence under
`components/jeronimo/stages/**` and `shell/**`. `debug` is not animated.

### Stage 1 — Problem

Checking and portfolio nodes enter 60ms apart. The purchase amount counts once to
`purchaseAmountCents`. Trigger is first paint, before any fetch. Meaning is liquid cash versus
invested balance: `nodes[].kind`, `nodes[].balanceCents`, `nodes[].label`, `purchaseAmountCents`,
`merchant`. The button only starts the request.

### Stage 2 — Analysis

Each `flows[]` path draws in candidate order. `feasible: false` draws, then `Shake`, and stays
struck through. The recommended id draws last and holds. Trigger is the response. While the request
is in flight, `ThinkingTrail` uses fixed labels. No fake percent. An immediate result is a short
draw, not a loader. Meaning is checkout versus later funding: `flows[].phase`,
`flows[].amountCents`, `flows[].date`, `flows[].fromNode`, `flows[].toNode`,
`candidates[].feasible`, `candidates[].rejectionReasons`, `candidates[].kind`, `nodes[].locked`. A
`phase: "checkout"` card path does not reduce checking. A later sale is not the checkout. NVDA does
not draw a sale while `locked` is true.

### Stage 3 — Recommendation

The recommended candidate moves to the focal card. Cost counts to `costs.totalCents`. A null total
stays "Not computed" with `totalUnavailableReason`. Do not count toward zero. Trigger is
`recommendedCandidateId`, or `status === "infeasible"` with a null id. Fields: `status`,
`costs.totalCents`, `costs.combinedTaxCents`, `costs.interestCents`, `costs.forgoneYieldCents`,
`costs.totalUnavailableReason`, `lowestBalance`, later-phase flow dates, statement markers.
`needs_approval` shows approve. It does not say funded or safe.

### Stage 4 — Twist

NVDA locks. If the previous recommended flows included that holding, those paths leave and the new
paths draw. Cost counts from the previous `totalCents` to the next, including a decrease. A paycheck
marker moves when `timeline.markers[].date` changes. The floor line moves with
`timeline.checkingFloorCents`. Trigger is a refetch: NVDA toggle, paycheck date, purchase amount,
floor, or market haircut. Drop a response whose request id is older than the latest. Protecting NVDA
is the 5 to 5915 change. The 20% haircut is the 5915 to 1899 change. Animate the number that
arrived. A new `infeasible` status uses the stage-2 rejection treatment and does not land on the
success pose. Fields: `policiesApplied`, `portfolioImpact.soldInstrumentKeys`,
`portfolioImpact.protectedInstrumentKeys`, `timeline.markers`, `timeline.checkingFloorCents`.

### Stage 5 — Impact

Three lines interpolate by date: `timeline.baseline`, `timeline.withPurchase`, then
`timeline.withPlan` if it is non-empty. Days under `timeline.checkingFloorCents` use the copper
marker. An empty `withPlan` is a caption, not a third line. Also read `floorViolations[]` (`date`,
`balanceCents`, `floorCents`, `shortfallCents`).

Reset returns to stage 1 and drops the last analysis. It does not write a balance. Every control is
a button. A drag of amount or paycheck date commits on pointer-up and refetches. Scrubbing the
timeline highlights a day and does not recompute.
