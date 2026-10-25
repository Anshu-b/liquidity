# Integration

Agent E wires the demo to the finance engine, Convex, and the provider adapters. Section components
still render `DemoScreenModel`. They do not import Convex, the engine, or the adapters.

## Request flow

```mermaid
sequenceDiagram
  participant Browser
  participant Route as Next route
  participant Engine as lib/finance
  participant Store as Convex or memory
  participant Adapter as Claude / CREAO / Nessie

  Browser->>Route: POST /api/session
  Route->>Store: createDemoSession
  Store-->>Route: session id and token
  Route-->>Browser: Set-Cookie liquidity_demo

  Browser->>Route: POST /api/plan
  Route->>Store: getWorkspace
  Route->>Engine: optimizeFunding, projectDailyBalances, assessSafeToSpend
  Route->>Store: storeFundingPlan and propose work item
  Route-->>Browser: CreatePlanResponse

  Browser->>Route: POST /api/scenarios
  Route->>Store: inject event and bump snapshotVersion
  Browser->>Route: POST /api/plan
  Route->>Engine: optimizeFunding on the shifted inflow

  Browser->>Route: POST /api/actions approve
  Route->>Store: user transition plus NESSIE_NOT_CONFIGURED note
  Note over Browser,Route: POST execute from the browser is 403

  Browser->>Route: POST /api/assistant
  Route->>Engine: explanationFacts
  Route->>Adapter: claude.explain
  Route->>Store: provider run, completed only when live

  Browser->>Route: POST /api/recovery
  Route->>Adapter: buildIncidentPacket then startRecovery
  Route-->>Browser: pending or failed, immediately
  Route->>Adapter: poll getRecovery until the background budget
  Route->>Engine: optimizeFunding only for a live completion
```

The cookie is HttpOnly. It holds the session id and the token. Convex stores `SHA-256(token)`. The
JSON body does not include the token. Response headers `x-demo-session-id` and
`x-demo-session-token` exist so the browser can open `ConvexClient.onUpdate` when the server is
talking to a deployment that exports the functions. The in-memory gateway sets
`x-liquidity-live: memory` and omits the URL, so the page keeps using `GET /api/workspace`.

## Where the process stores data

`getGateway` uses `ConvexHttpClient` whenever `NEXT_PUBLIC_CONVEX_URL` is set. It does not fall back
to memory when that deployment has no functions. Force the in-memory gateway with one command:

```bash
LIQUIDITY_CONVEX_DRIVER=memory pnpm dev
```

Leave the driver unset and set the URL to use the deployment:

```bash
NEXT_PUBLIC_CONVEX_URL=https://<deployment>.convex.cloud pnpm dev
```

The memory client lives on `globalThis` so every route handler shares it. It is not a deploy, and it
does not mark a provider connected. `POST /api/demo/reset` (`pnpm demo:reset`) discards that memory,
or resets the cookie sessions when the driver is HTTP. Reload `/demo` afterward.

## API routes

Money fields are integer cents. Dates are `YYYY-MM-DD`. Errors use
`{ error: { code, message, retryable }, requestId }`.

| Route                              | Body                                                                                                              | Success                                                                                    | Failure                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `POST /api/session`                | `{ personaId, reset? }`                                                                                           | `{ sessionId, personaId, snapshotVersion, requestId }` and the cookie                      | 400 invalid body, 401 reset without a cookie                      |
| `POST /api/demo/reset`             | none. Memory mode ignores the cookie                                                                              | `{ applied, mode, detail, requestId }`                                                     | 500 when Convex refuses a cookie reset                            |
| `GET /api/session`                 | cookie                                                                                                            | `{ sessionId, personaId, expiresAt, requestId }`                                           | 401                                                               |
| `GET /api/workspace`               | cookie                                                                                                            | `WorkspaceSnapshot`                                                                        | 401                                                               |
| `POST /api/scenarios`              | `{ event, expectedSnapshotVersion }`                                                                              | new counter and invalidated plan ids                                                       | 409 stale counter                                                 |
| `POST /api/plan`                   | obligation ids, `horizonDays` 60 or 180, counter, optional override. Header `x-liquidity-stress` is `0` or `0.25` | plan, candidates, daily forecast                                                           | 409 stale counter                                                 |
| `POST /api/actions`                | work item, `approve` / `reject` / `cancel` / `execute`, counter, idempotency key                                  | new work-item state                                                                        | 403 for browser `execute`. Nothing is marked posted               |
| `POST /api/assistant`              | `{ message, planId?, expectedSnapshotVersion }`                                                                   | `answer`, `evidenceRefs`, `modelStatus`, `requestId`, `provenance`, optional `policyDraft` | 409 stale counter. A restriction sentence does not call the model |
| `GET /api/policies`                | cookie                                                                                                            | policies, effective restrictions, snapshot version                                         | 401                                                               |
| `POST /api/policies/drafts`        | holding or sentence, `expectedSnapshotVersion`                                                                    | draft id and proposed policy. Nothing is saved                                             | 400 ambiguous symbol, 409 `STALE_SNAPSHOT`                        |
| `POST /api/policies`               | `{ draftId, expectedSnapshotVersion }`                                                                            | policy, new counter, invalidated plan ids                                                  | 409 `STALE_SNAPSHOT`. A repeat confirm is idempotent              |
| `PATCH /api/policies/:policyId`    | narrow updates, counter, `confirmRelaxation`                                                                      | updated policy                                                                             | 403 `POLICY_CONFIRMATION_REQUIRED` when loosening                 |
| `DELETE /api/policies/:policyId`   | `{ expectedSnapshotVersion, confirmRemoval: true }`                                                               | soft-deleted policy                                                                        | 403 without `confirmRemoval`                                      |
| `POST /api/recovery`               | `{ workItemId, expectedSnapshotVersion }`                                                                         | `recoveryRunId`, `pending` or `failed`, provenance. Returns before the poll finishes       | 409, 400                                                          |
| `GET /api/recovery?recoveryRunId=` | cookie                                                                                                            | status, `analysis`, the six proposal fields when parsed, provenance                        | 403 another session, 400 unknown id                               |
| `GET /api/providers/status`        | none                                                                                                              | one row per provider, including `provenance`                                               | 503 if a health check throws                                      |

`evidenceRefs` on the assistant are the strings from `explanationFacts`. A provider run is stored as
`completed` only when Claude's provenance is `live` and `modelStatus` is `completed`. A fixture
explanation is `failed` with error code `FIXTURE_NOT_COMPLETED`.

Recovery builds the packet with `buildRecoveryPacket`, then `startRecovery`. The background loop
waits `CREAO_POLL_INTERVAL_MS` (4.5 seconds) between polls, doubles that wait up to
`CREAO_POLL_CAP_MS` (20 seconds) when the fallback mentions HTTP 429, and stops at
`CREAO_BACKGROUND_BUDGET_MS` (45 seconds). A live `completed` proposal is stored and later reads
return it without calling CREAO. If `snapshotVersion` moved, the result is dropped and the run is
not completed. A live `completed` handle recomputes with `optimizeFunding`. `provenance: "fixture"`
or `providerStatus: "failed"` is not a finished CREAO run.

`GET /api/providers/status` calls `healthCheck` on Claude, CREAO, Nessie, and the cut CRS, market,
and FHFA adapters, and reports Auth0 as `not_configured`. `connected` and `liveCallVerified` are
copied from the adapter. Claude's health check does not call the model.

Nessie `readActivity` becomes ledger rows only when provenance is `live`. Fixture transactions are
dropped. A transfer sets execution only when status is `posted`, provenance is `live`, and
`providerReference` is set. `unknown` is not sent again. The browser never calls `transfer`. Convex
rows store the run id and status, not the raw body and not the key.

Adapter construction is `getAdapters` in `app/api/_lib/adapters.ts`:

```ts
import { explanationFacts } from "@/lib/finance";
import { buildIncidentPacket, createClaudeAdapter } from "@/lib/agents";
import { createCreaoAdapter, createNessieAdapter } from "@/lib/providers";
```

`explanationFacts` and `buildIncidentPacket` are called from `app/api/_lib/assistant.ts` and
`app/api/_lib/recovery.ts`. There is no stub registry left in `lib/api`.

## Screen model

`buildLiveScreenModel` fills the same `DemoScreenModel` the panels already render.
`buildDemoScreenModel` remains for the offline fallback when the session route fails.

| Field                               | Fixture fallback        | Live                                                                       |
| ----------------------------------- | ----------------------- | -------------------------------------------------------------------------- |
| `autopilot.net`, work rows, horizon | Alex oracle             | Sum of `savings_transfer` actions from `optimizeFunding`                   |
| `autopilot.forecast`                | Oracle points           | `projectDailyBalances` via the plan's `DailyForecast[]`                    |
| `autopilot.safeToSpend`             | Unpublished null        | `assessSafeToSpend`. Alex is $291.00                                       |
| Delay paycheck 8 days               | Oracle $1,519 to $3,709 | Same cents from the engine after `payroll_delayed`                         |
| `capital.strategies[].cost`         | Unpublished null        | `estimatedCostCents`. Ishayu's chosen plan is $1,873.97                    |
| `capital.stress`                    | Illustrative copy       | `quoteExistingDraw` tokens on the plan                                     |
| `activity.rows`                     | Local audit array       | Convex `auditEvents`. Live socket when the deployment is reachable         |
| Provider row                        | "Not configured"        | Adapter `healthCheck`, with the words fixture or live                      |
| Ask answer                          | Fixture quotation       | `POST /api/assistant`. Title is `Claude · fixture` or `Claude · live`      |
| `capital.guardrails`                | Omitted                 | Live Ishayu snapshot only. Empty policies do not change the $1,873.97 plan |

## Run the demo

From a clean checkout, with no provider keys:

```bash
pnpm install
pnpm dev
```

Open `http://127.0.0.1:3000/demo`. The first load opens an Alex session and runs the engine. The
source line says "Finance engine". Stress test, then "Delay paycheck by 8 days", moves the savings
total from $1,519.00 to $3,709.00. Review and approve records the decision. Activity shows "Approved
plan v2" and `NESSIE_NOT_CONFIGURED`. Scenario B opens Capital Studio.

That is one install and one dev server. No Convex deploy and no Vercel deploy.

```bash
pnpm verify
pnpm exec playwright install chromium
pnpm test:e2e
```

`pnpm test:integration` runs `tests/integration` through the in-memory gateway. It is not a live
provider pass. `pnpm smoke:providers` is the opt-in sponsor probe and is not part of verify.
