# `components/demo`

The working product on `/demo`. On the public host that page is <https://liquidity-app.biz/demo>.
`https://www.liquidity-app.biz` redirects to the apex, and
<https://liquidity-ten-eosin.vercel.app/demo> is the same deployment. Sections are in-page, not
routes: Autopilot, Capital Studio, Activity, and Ask. The page runs with no backend. A reducer
stands in for Convex, and a screen model stands in for the finance engine.

## Figma map

| Frame                               | What renders it                                             |
| ----------------------------------- | ----------------------------------------------------------- |
| 02 Autopilot, paycheck on time      | `AutopilotSection` while `state.alex.payroll` is `on_time`  |
| 03 Stress-test menu                 | `ScenarioToolbar`                                           |
| 04 Payroll delayed, $1,519 → $3,709 | Same section after `delay-payroll`. The banner is the hero. |
| 05 Approval drawer                  | `ApprovalDrawer`                                            |
| 06 Activity                         | `ActivitySection`                                           |
| 07 Capital Studio                   | `CapitalStudioSection` for Jordan                           |

Frame 02's safe-to-spend dollar, frame 04's shortfall dollar, and frame 07's strategy costs are
designer estimates. They are not rendered. The screen says **Not computed** and names why. The
$1,519, $3,709, $625, and $3,084 figures are the Alex oracle (the last one is delayed net minus the
early top-up).

## How a click becomes a pixel

```text
app/demo/page.tsx
  loads alex/jordan seeds and oracles from @/lib/demo
  passes them as props to DemoApp
        │
        ▼
useDemoController
  useReducer(demoReducer)          components/demo/state/reducer.ts
  buildDemoScreenModel(...)        components/demo/view-model/fromFixtures.ts
        │
        ▼
DemoShell and the section components
  read DemoScreenModel only
  dispatch DemoAction only
```

Panels do not import `@/lib/demo`, do not format oracle fields themselves, and do not contain a
dollar literal. `MoneyFigure` calls `formatUsd`. `MoneyAmount` in `components/ui` has no size prop,
so display totals use `MoneyFigure` in this folder. It is the same integer-cent formatter.

## Integration seam

Replace `buildDemoScreenModel` in `view-model/fromFixtures.ts`. Keep `DemoScreenModel` in
`view-model/types.ts`.

The replacement should accept a `WorkspaceSnapshot` plus the latest `CreatePlanResponse` (both from
`@/lib/contracts`) and return the same `DemoScreenModel`. Then delete the reducer, or keep it only
as a fallback when `fetchWorkspace` fails. Do not teach `AutopilotSection` a second prop type.

Fields the engine owns, and what the fixture builder does today:

| Field                          | Fixture behavior                                                                                                    | Swap in                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `autopilot.net`                | Alex oracle on-time or delayed total                                                                                | `FundingPlan` sum of savings actions, or the plan's published contribution          |
| `autopilot.safeToSpend.amount` | `null`                                                                                                              | Protected-lane safe-to-spend from Agent A. Leave `null` if the engine is uncertain. |
| `autopilot.forecast`           | A handful of anchors derived from the oracle and the plan's stated order. Caption says it is not a daily projector. | `DailyForecast[]`                                                                   |
| `autopilot.works`              | Stable ids in `view-model/ids.ts`. Amounts from the oracle.                                                         | `WorkItem` rows for the session                                                     |
| `capital.strategies[].cost`    | `null`. `costOracle` is null.                                                                                       | `estimatedCostCents` per candidate                                                  |
| `capital.stress`               | 25% scale of the oracle marks, labeled illustrative                                                                 | Agent A's stress result                                                             |
| `activity.rows`                | `AuditEvent`s the reducer appends, including denied rows                                                            | Convex audit query                                                                  |
| `providers`                    | Every row `not_configured`, `liveCallVerified: false`                                                               | `ProviderHealth` from `GET /api/providers/status`                                   |
| `approval`                     | Local checks. Approve does not post.                                                                                | `POST /api/actions`. A browser `execute` must stay 403.                             |

`MoneySlot.source` is `fixture-oracle`, `fixture-arithmetic`, or `engine`. A null `amountCents` must
stay null in the component. Do not backfill a designer number in the panel.

Hashes from `fixtureFingerprint` are not provider request ids. They are stable so Activity and
`/how-built` quote the same strings.

## State

`DemoState` lives in `state/types.ts`. `demoReducer` is pure. It bumps `snapshotVersion` on delay,
expense, reject, approve, reset, and the market-drop toggle. It appends `AuditEvent`s. It never
deletes one. Reset builds a new initial log and a higher version.

Alex decisions:

- `pending` — proposal can be approved, unless an unexpected expense made it stale
- `approved` — user edge recorded, then a gateway event with `NESSIE_NOT_CONFIGURED`. Work stays
  "Approved · simulation only". It is not `POSTED`.
- `rejected` — proposal refused. Nothing is simulated as posted.

CREAO after a delay is a pending chip plus an audit row that says the call was not sent. The copy
says it is not a completed run. Do not flip that chip to completed without a real run id.

The unexpected expense is the plan's $1,200 stress input (`EMERGENCY_EXPENSE_CENTS` in
`view-model/ids.ts`). The oracle does not reprice it, so approval disables.

## Presenter shortcuts

Ignored while an input, textarea, or select is focused. Also ignored with a modifier key.

| Key   | Action                                            |
| ----- | ------------------------------------------------- |
| `1`   | Autopilot                                         |
| `2`   | Capital Studio                                    |
| `3`   | Activity                                          |
| `4`   | Ask                                               |
| `A`   | Scenario A, Alex                                  |
| `B`   | Scenario B, Ishayu                                |
| `D`   | Delay paycheck 8 days, and show Autopilot         |
| `E`   | Unexpected expense. Invalidates the plan.         |
| `T`   | Reject the current transfer                       |
| `R`   | Reset to the canonical fixture                    |
| `P`   | Open or close the approval drawer                 |
| `?`   | Shortcut card                                     |
| `Esc` | Close the menu, the drawer, and the shortcut card |

`D` is the golden path. The before/after banner uses a short pulse. Currency does not count up.
`prefers-reduced-motion` collapses the pulse.

## Components

| File                       | Props                                               | What to edit                                                                            |
| -------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `DemoApp.tsx`              | `DemoControllerInput` (both seeds and both oracles) | Wiring only.                                                                            |
| `DemoShell.tsx`            | `model`, `dispatch`, `children`                     | Sidebar, top bar, mobile tabs.                                                          |
| `PersonaSwitch.tsx`        | `personaId`, `onSelect`                             | Alex and Jordan only. Do not add T01–T12.                                               |
| `ScenarioToolbar.tsx`      | `model`, `dispatch`                                 | Menu chrome. Labels come from `model.stressItems`.                                      |
| `AutopilotSection.tsx`     | `autopilot`, `emergencyNote`, `dispatch`            | Section layout.                                                                         |
| `AccountGrid.tsx`          | `accounts`                                          | Four tiles.                                                                             |
| `CashForecast.tsx`         | `forecast`                                          | SVG scale only. Do not invent points here.                                              |
| `ObligationsPanel.tsx`     | `rows`, `total`                                     | Bill list.                                                                              |
| `PlanCard.tsx`             | `autopilot`                                         | Funding total. `data-testid="funding-total"` lives here.                                |
| `FundingStack.tsx`         | `works`, `pulse`                                    | The flow graphic.                                                                       |
| `StrategyComparison.tsx`   | `strategies`, optional `heading`                    | Shared by Autopilot and Capital Studio.                                                 |
| `AgentPanel.tsx`           | `autopilot`                                         | Safe-to-spend gap and the CREAO chip.                                                   |
| `ApprovalDrawer.tsx`       | `approval`, `dispatch`                              | Dialog. Approve dispatches `approve`.                                                   |
| `CapitalStudioSection.tsx` | `capital`, `dispatch`, optional session fields      | Jordan. Inputs recompute a live session. The fixture fallback leaves costs unpublished. |
| `AssetPanel.tsx`           | `assets`                                            | Left column. Property badge says not spendable.                                         |
| `ValuationBadge.tsx`       | `method`, `date`                                    | Method and date only.                                                                   |
| `ActivitySection.tsx`      | `activity`, `dispatch`                              | Audit plus proof.                                                                       |
| `AuditTimeline.tsx`        | `rows`                                              | Newest first. `data-testid="audit-log"`.                                                |
| `AskPanel.tsx`             | `ask`, `dispatch`                                   | Three prompts. Answers are quotations, not Claude.                                      |
| `IntegrationStatus.tsx`    | `health`, optional `tone`                           | "Connected" only when `status` is `connected` and `liveCallVerified` is true.           |
| `ShortcutHelp.tsx`         | `open`, `dispatch`                                  | The key card.                                                                           |
| `MoneyFigure.tsx`          | cents, size, tone, label                            | Null renders "Not computed".                                                            |

## Adding or removing a section

1. Add the id to `DemoSection` in `state/types.ts`.
2. Handle it in `set-section`, and add a shortcut in `useDemoController.ts` and `ShortcutHelp.tsx`.
3. Add a nav item in `DemoShell.tsx`.
4. Render it from `DemoApp.tsx`.
5. If it shows money, add fields to `DemoScreenModel` and fill them in `buildDemoScreenModel`. Do
   not hard-code the amount in the section.

Removing a section is the same list in reverse. Leave the oracle files alone.

## Portfolio guardrails

`PortfolioGuardrails` renders inside Capital Studio when the live screen model includes
`capital.guardrails`. The fixture fallback omits that field, so the offline oracle screen does not
grow a fourth page or a second persona. Protect and Avoid selling create a draft. Save restriction
is the only control that confirms it. The panel does not say that assets were sold.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Do not add `app/api` routes from
this folder. Do not mark a provider connected. Do not set a work item to `POSTED` from the browser.
