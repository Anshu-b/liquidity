# `components/demo`

Empty on purpose. Agent C builds the working product on the single route `/demo`. Sections are
in-page, not new routes: Autopilot, Capital Studio, Activity, Ask.

## Owns

| Component                | Responsibility                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `DemoShell.tsx`          | Sidebar on desktop, overflow tabs on a 375px screen. Persona name, fictional label, reset. |
| `PersonaSwitch.tsx`      | Alex Morgan and Jordan Lee only.                                                           |
| `AccountGrid.tsx`        | Checking, savings, card current and statement balances.                                    |
| `CashForecast.tsx`       | Confirmed and expected inflows visually distinct. Axes or labels required.                 |
| `ObligationsPanel.tsx`   | Due dates for rent, utilities, statement.                                                  |
| `PlanCard.tsx`           | Selected plan, status, cost.                                                               |
| `FundingStack.tsx`       | Cash, savings, and other sources converging on an obligation.                              |
| `StrategyComparison.tsx` | Selected plan versus alternatives.                                                         |
| `ScenarioToolbar.tsx`    | Delay paycheck, unexpected expense, reject transfer, reset.                                |
| `ApprovalDrawer.tsx`     | Approve, reject, cancel. Disabled when the plan is stale.                                  |
| `AuditTimeline.tsx`      | Actor, timestamp, allowed or denied, reason.                                               |
| `AgentPanel.tsx`         | Claude explanation and CREAO pending state. Pending is not completed.                      |
| `AssetPanel.tsx`         | Jordan's assets. Property equity is labeled as not spendable.                              |
| `ValuationBadge.tsx`     | Valuation method and date.                                                                 |
| `IntegrationStatus.tsx`  | Connected, scenario-only, unavailable, or last observation. Text, not color alone.         |

## Public interface

Props should be contract types: `FinancialAccount`, `FundingPlan`, `DailyForecast`, `WorkItem`,
`AuditEvent`, `ProviderHealth`. Until `GET /api/workspace` exists, a panel may take a `PersonaSeed`
and must label the screen as fixture data.

Suggested shell props: `{ persona: PersonaSummary; snapshotVersion: number }`. Do not take a raw
persona id from the query string and treat it as authority.

## Must not import

`convex`, `lib/finance`, `lib/providers`, `lib/agents`, `lib/auth`. Call the BFF through `@/lib/api`
once Agent E implements `fetchWorkspace`. Do not compute $1,519 in the component. Display the plan
the server returned, or the oracle while the screen is still a fixture and says so.
