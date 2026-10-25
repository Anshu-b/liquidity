# Provider adapters

Agent D owns this layer. Agent E wires it into `app/api`. The UI must not import it.

Deterministic money stays in `@/lib/finance`. These modules call sponsors, validate the JSON, and
label every result `live` or `fixture`. A fixture is not a sponsor response.

## Layout

| Path                                           | Role                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------- |
| `lib/providers/registry.ts`                    | `createProviderRegistry()` builds every adapter from one environment.     |
| `lib/providers/http.ts`                        | 8 second budget, one retry, errors that omit the URL and the body.        |
| `lib/providers/mode.ts`                        | `LIQUIDITY_PROVIDER_MODE` plus the presence of a key.                     |
| `lib/providers/nessie/`                        | Capital One Nessie sandbox. Read accounts, purchases, and deposits.       |
| `lib/providers/creao/`                         | CREAO Recovery Investigator on the agent.creao.ai app API.                |
| `lib/providers/alpaca/`                        | Read-only Alpaca daily bars. Live only when the market-data gate is open. |
| `lib/providers/crs/`, `marketPrices/`, `fhfa/` | Cut. They report `not_configured` and throw. `getPrices` stays cut.       |
| `lib/agents/explainer/`                        | Claude explainer. Facts in, citation-checked prose out.                   |
| `lib/agents/recovery.ts`                       | `buildIncidentPacket`. It does not invent summaries.                      |
| `lib/providers/nessie/seed.ts`                 | Optional sandbox seed for Alex and Jordan.                                |
| `scripts/smoke-providers.ts`                   | `pnpm smoke:providers`. Live calls only when keys exist.                  |
| `scripts/smoke-market.ts`                      | `pnpm smoke:market`. Opt-in Alpaca probe. Prints no keys.                 |

`createClaudeAdapter` is exported from `@/lib/agents` and `@/lib/agents/explainer`.
`createCreaoAdapter` is exported from `@/lib/providers/creao` and `@/lib/agents`.
`createNessieAdapter` and `createAlpacaMarketAdapter` are exported from `@/lib/providers`.

## Response provenance

`provenance` on an adapter result is the string `live` or `fixture`. It is not the financial
`Provenance` object (`origin`, `observedAt`, `verification`).

| Value     | Meaning                                                               |
| --------- | --------------------------------------------------------------------- |
| `live`    | This process received a sponsor body and it matched the schema.       |
| `fixture` | The offline catalog, or a deterministic template after a failed call. |

`fallbackReason` is set when the fixture path was used, or when a live transfer is `unknown` or not
yet `posted`. It must not contain a key or a raw body. Logs go through `redactSecrets`.

A CREAO handle cannot be `providerStatus: "completed"` with `provenance: "fixture"`. A Nessie
transfer cannot be `status: "posted"` with `provenance: "fixture"`. Both pairs fail Zod.

Fixture accounts use `observation.origin: "scenario"`. Live Nessie accounts use
`origin: "nessie_sandbox"` and `executionEnabled: false`. A read is not an acknowledgement that
money moved.

## Mode selection

`LIQUIDITY_PROVIDER_MODE` is read per process.

| Mode          | Key                | Result                        |
| ------------- | ------------------ | ----------------------------- |
| `fixture`     | present or missing | Fixture. No network.          |
| `live`        | missing            | Fixture. Reason: key missing. |
| `live`        | set                | Live.                         |
| empty         | missing            | Fixture.                      |
| empty         | set                | Live.                         |
| anything else | either             | Fixture.                      |

Each adapter decides on its own key: `ANTHROPIC_API_KEY`, `CREAO_API_KEY`, `NESSIE_API_KEY`.

## Timeouts, retry, fallback

One operation has a wall-clock budget of 8 seconds, including a single retry. Nessie's per-attempt
ceiling stays 6 seconds (`NESSIE_ATTEMPT_TIMEOUT_MS`). Claude's contract ceiling is 12 seconds; this
adapter stops at 8.

| Call                                        | Retry                                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Claude `explain`, Nessie reads, CREAO `GET` | Once, on a dropped connection, a timeout that still has budget, or 429/502/503 (Claude also 500 and 529). |
| Nessie `POST /transfers`                    | Never. A lost response is `status: "unknown"`. The write is not sent again.                               |
| CREAO `POST /runs`                          | Once on 429 only. A timeout is not repeated. `developer.creao.ai` is not called.                          |

When a read or an explanation fails, the method logs one redacted line and returns the fixture with
`provenance: "fixture"`. `listAccounts` then serves the Alex and Jordan catalog. `getAccount` does
that only when the id is already a fixture id. An unknown id throws `ProviderNotFoundError` instead
of substituting another balance.

A Nessie transfer does not fall back to a fake post. Fixture mode returns `failed`. A lost live
write returns `unknown` and `provenance: "live"`.

## Claude explainer

`explain` takes `ClaudeExplainRequest`. Put the return value of `explanationFacts(...)` in
`evidenceRefs`. The adapter does not import `@/lib/finance` and does not choose a plan.

The live call is `POST https://api.anthropic.com/v1/messages` with `anthropic-version: 2023-06-01`,
model `claude-sonnet-5-5` unless `ANTHROPIC_MODEL` is set, `max_tokens` 1024, and
`output_config.effort: "low"`. The body has no `tools` field. `CLAUDE_READ_ONLY_TOOLS` stays the
contract list and is not sent, so there is no tool round and no execution tool.

The model must return JSON `{ summary, tradeoff, citedFacts }`. `citedFacts` must be exact strings
from `evidenceRefs`. Any `$` amount in the answer must appear in the facts, or be the same integer
cents under another format (`$1,519` and `$1,519.00`). Otherwise the text is discarded and the
result is the deterministic template, `modelStatus: "unavailable"`, `provenance: "fixture"`.

| Situation                 | `modelStatus` | `provenance` |
| ------------------------- | ------------- | ------------ |
| Fixture mode, or no key   | `unavailable` | `fixture`    |
| Timeout                   | `timed_out`   | `fixture`    |
| HTTP or citation failure  | `unavailable` | `fixture`    |
| Citation-clean model text | `completed`   | `live`       |

`healthCheck` does not call Anthropic. When `ANTHROPIC_API_KEY` is set and the mode is live, status
is `connected`, `liveCallVerified` is false, and provenance stays `fixture` until `explain` returns
a citation-clean `live` result in that process. After that call, `liveCallVerified` is true and
provenance is `live`. A missing key stays `not_configured`. The screen shows "Not verified" until
the call succeeds and "Connected" only when `liveCallVerified` is true.

## CREAO Recovery Investigator

The owner's key is an app-scoped API Trigger key (`capi_`). A live probe on 2026-10-24 returned 401
for every `developer.creao.ai` `/v1` and `/v2` call. The working surface is the app API. Decision 48
described the `/v2` client. Decision 58 replaces it. The adapter does not call `developer.creao.ai`.

| Item   | Value                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Base   | `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`                                                                                                                          |
| Auth   | `Authorization: Bearer`. The key is not a query parameter.                                                                                                                     |
| Agent  | `CREAO_AGENT_ID` is required. There is no baked-in id. The previous id may change when the agent is rebuilt.                                                                   |
| Health | `GET /runs` → 200 `{ runs, limit, offset }`. An empty `runs` array still proves the key. There is no `/me`.                                                                    |
| Start  | `POST /runs` with `{ "inputs": { "incident": "<json string>" } }`. `inputs` must be an object. HTTP 202 `{ id, status: "pending", appId, appName }`. The run id field is `id`. |
| Poll   | `GET /runs/{id}`. Status moves `pending` → `running` → a terminal status. Terminal values are `completed`, `failed`, and `cancelled`.                                          |

`GET` of the app, `/schema`, and `/inputs` returned 403 `API_KEY_SCOPE_RESTRICTED`. The trigger key
cannot read the input schema. The body above is the one that returned 202.

A pending poll returns `result: null`. That run stays `pending` with `provenance: "live"`. One poll
that fails to parse keeps the stored live handle and is retried. A poll timeout after a run id
exists stays `provenance: "live"` and `providerStatus: "timed_out"`.

A finished run puts the six-key proposal in `result.artifacts[]`. The file name is not fixed.
Observed names include `investigation.json` (title `Investigation Output`),
`liquidity_recovery_finding.json` (title `Liquidity Recovery Finding`), and
`liquidity_recovery_investigation.json`. Every JSON artifact is a candidate, by content type or by a
`.json` extension. The id and title only order the list. Matching is case-insensitive, and hyphen,
underscore, and space are the same character. Names containing `liquidity`, `recovery`,
`investigat`, or the work item id come first. The adapter downloads at most five of those URLs with
the Bearer key and keeps the first body that parses and matches the strict schema below. A code
fence, or a nest under `result`, `output`, or `response`, is unwrapped. The response is often a 302
to S3, and the redirect is followed with no `Authorization` header. `result.text` is run metadata
and can contain the operator's login email, so it is not logged, stored, or shown. It is parsed only
for a six-field object, including a legacy `{"response":"<json>"}`. `result.chatText` is prose. The
first JSON object in that prose is a last fallback. `cancelled` is stored as `failed`.

`completed` does not mean the text is a recovery. The hosted agent that answered the probe was a
market-analysis agent and said the input did not match its form. The adapter validates each
downloaded JSON artifact, then `result.text`, against the output contract below. When a JSON body
was parsed and neither it nor `result.text` is that proposal, the handle is
`providerStatus: "failed"`, `provenance: "fixture"`, and `fallbackReason`
`degraded: CREAO completed without a Recovery Investigator proposal`. The external run id is kept.
That handle is not a finished sponsor recovery. A completed run that has no JSON artifact yet stays
retryable instead.

A 429, a 5xx, a missing artifact, or a failed artifact download on a run CREAO reports `completed`
stays `providerStatus: "running"` for five polls. The sixth miss uses the fixture note above. A 429
before CREAO has reported `completed` does not count toward that limit. Once a poll parses a live
`completed` proposal, later `getRecovery` calls return the stored handle and do not call CREAO or
download the artifact again. Convex `recoveryResults` stores those parsed fields. A live `completed`
row is not replaced by a fixture. `result.text` is still not stored.

`proposedCandidateId` is copied only when it is one of `approvedCandidateIds`. Any other id is
omitted and named in `warnings`. The other five fields stay. When that id is null, omitted, or
dropped, and `approvedCandidateIds` is not empty, `recommendedCandidateId` is the first approved id.
That list is the engine's ranking, winner first. `recommendationSource` is `creao` when the id is
CREAO's and `engine` when the app filled it. The engine id is not written into
`proposedCandidateId`. The recovery panel says "CREAO pick" or "Engine pick". `GET /api/recovery`
returns `failureCause`, `comparison`, `proposal`, `evidence`, `nextQuestion`, `proposedCandidateId`,
`recommendedCandidateId`, and `recommendationSource` beside `analysis` and `evidenceRefs`.

`buildIncidentPacket` checks for credential-shaped text and does not add bank ids. The POST body
flattens the packet into strings inside `inputs.incident`:

```json
{
  "inputs": {
    "incident": "{\"workItemId\":\"work-alex-1\",\"snapshotVersion\":\"4\",\"beforePlanSummary\":\"...\",\"afterPlanSummary\":\"...\",\"infeasibilityReasons\":\"payroll-delayed\",\"approvedCandidateIds\":\"cand-1\",\"allowedActions\":\"recompute\"}"
  }
}
```

Every value inside that JSON is a string. Arrays are joined with newlines.

The output contract, which `response` must be when parsed as JSON:

```json
{
  "failureCause": "one sentence",
  "comparison": "one sentence comparing the allowed actions",
  "proposal": "one sentence that does not claim money moved",
  "evidence": ["short strings from the incident"],
  "nextQuestion": "one question for the user",
  "proposedCandidateId": "an id from approvedCandidateIds, or null"
}
```

Extra keys are rejected. `evidence` needs at least one string. A candidate id outside
`approvedCandidateIds` is omitted. The proposal is kept, and `warnings` names the dropped id. The
app may then set `recommendedCandidateId` to the first approved id and `recommendationSource` to
`engine`. That default is not part of the CREAO JSON.

The adapter stores a settled run in memory for the process. `getRecovery` polls once per call. It
does not loop for 45 seconds. The background loop and the demo client wait `CREAO_POLL_INTERVAL_MS`
(4.5 seconds) between polls. A fallback that mentions HTTP 429 doubles that wait up to
`CREAO_POLL_CAP_MS` (20 seconds). The loop stops at `CREAO_BACKGROUND_BUDGET_MS`, without blocking
the UI. `app/api/_lib/recoveryPacket.ts` fills `approvedCandidateIds` from ranked plans whose sale
legs pass `validateSaleLegs`. When the newest scenario invalidated a feasible plan,
`infeasibilityReasons` names the scenario, the before and after safe-to-spend cents, and the
obligation and action diff.

A start that fails before a run id exists returns the fixture note: `providerStatus: "failed"`,
`provenance: "fixture"`, analysis that quotes the packet. A poll timeout after a run id exists stays
`provenance: "live"` and `providerStatus: "timed_out"`.

### Verified with a live `capi_` key on 2026-10-24

- `developer.creao.ai` `/v1` and `/v2` return 401 for this key.
- `GET /runs` returns 200 `{ runs: [], limit, offset }`.
- `GET` app, `/schema`, and `/inputs` return 403 `API_KEY_SCOPE_RESTRICTED`.
- `POST /runs` with `{"inputs":{"incident":"<text>"}}` returns 202
  `{ id, status: "pending", appId, appName }`. A string `inputs` returns 400 `INVALID_INPUT`.
- `GET /runs/{id}` moves `pending` → `running` → `completed` in about 12 seconds.
- A pending body is
  `{ id, status: "pending", threadId, result: null, errorCode: null, startedAt, completedAt: null, createdAt }`.
- A completed body is
  `{ id, status, threadId, result: { text, chatText, artifacts }, errorCode, startedAt, completedAt, createdAt }`.
- `result.text` is metadata (`task`, `input`, `operator`, `children_count`). `operator` is an email
  and is not stored. `result.chatText` is prose.
- `result.artifacts[]` entries are `{ id, url, type, title }`. A JSON artifact is the six-key
  proposal. Live names have included `investigation.json`, `liquidity_recovery_finding.json`, and
  `liquidity_recovery_investigation.json`, not only `liquidity-recovery-<workItemId>.json`. The
  download URL is `https://agent.creao.ai/api/v1/runs/{id}/artifacts/download` and redirects to S3.

Not verified:

- A share URL.

### System prompt for the rebuilt agent

Create the agent at [agent.creao.ai](https://agent.creao.ai). Give it one string input named
`incident`. Paste this system prompt:

```text
You are the Liquidity Recovery Investigator. You run only after a funding plan becomes invalid
(delayed payroll, a new bill, or a denied transfer). You do not move money, approve a plan, or
invent a balance.

The user message is a JSON object in the input field "incident". Every value is a string:
workItemId, snapshotVersion, beforePlanSummary, afterPlanSummary, infeasibilityReasons,
approvedCandidateIds, and allowedActions. Reasons, candidate ids, and actions are separated by
newlines.

Return only a JSON object, with no markdown, using exactly these keys:
failureCause (string), comparison (string), proposal (string), evidence (array of strings),
nextQuestion (string), proposedCandidateId (string or null).

failureCause names why the plan no longer works, using the incident text.
comparison compares the allowed actions and does not add an action that is not listed.
proposal is the recovery to consider. It must not say a transfer posted.
evidence quotes short phrases that appear in the incident. At least one item.
nextQuestion is the one question to ask the user.
proposedCandidateId is one id from approvedCandidateIds, or null. Never invent an id.

Do not include dollar amounts that are not already written in the incident.
```

Set `CREAO_AGENT_ID` to the new app id. `pnpm smoke:providers` calls `GET /runs` and does not start
a recovery run.

## Nessie

Docs UI: [nessieisreal.com/docs](https://nessieisreal.com/docs) and
[prod.nessieisreal.com/docs](https://prod.nessieisreal.com/docs). The API host that answered on
2026-10-24 is `https://api.nessieisreal.com`. Override with `NESSIE_BASE_URL`. The key is the `key`
query parameter. Enterprise routes are not called.

| Method | Path                                           | Use                                                              |
| ------ | ---------------------------------------------- | ---------------------------------------------------------------- |
| GET    | `/customers/{id}/accounts` or `/accounts/{id}` | `listAccounts`, `readFinancialAccounts`, when a seeded id is set |
| GET    | `/accounts/{id}`                               | `getAccount` and transfer read-back                              |
| GET    | `/accounts/{id}/purchases`                     | `readActivity`                                                   |
| GET    | `/accounts/{id}/deposits`                      | `readActivity`                                                   |
| GET    | `/accounts/{id}/transfers`                     | Find `[idempotencyKey]` before a write                           |
| POST   | `/accounts/{id}/transfers`                     | Sandbox transfer. Not used in fixture mode.                      |

`NESSIE_TEST_CUSTOMER_ID` switches the list and the health probe to that customer. Without it, list
uses `/accounts`.

Dollar fields (`balance`, `amount`) become integer cents with `toFixed(2)`. A value that is not a
two-decimal money amount can round (`1.005` becomes 100 cents in JavaScript).

Purchases on checking or savings are expenses (negative cents). Deposits are income (positive
cents). A credit-card purchase increases `currentBalanceCents` on the account and uses a positive
liability leg. Cancelled rows are omitted. `executionEnabled` stays false.

The transfer description is suffixed with `[idempotencyKey]`. `posted` requires a Nessie status of
`completed` or `executed` and a successful read of both accounts. Anything else with an id is
`pending`. A 4xx on the POST is `failed`. A timeout, a network error, a 5xx, or a 2xx body that does
not match the transfer schema is `unknown`.

Fixture catalog (scenario dollars, fixture ids, not sandbox ids):

| Id                        | Balance |
| ------------------------- | ------- |
| `fixture-alex-checking`   | $1,800  |
| `fixture-alex-savings`    | $6,000  |
| `fixture-jordan-checking` | $4,000  |
| `fixture-jordan-savings`  | $8,000  |

Checking fixtures also expose one $12 purchase and one $20 deposit so the mapper can be tested.
Those amounts are not payroll and not an obligation.

### Verified on 2026-10-24

- `GET /customers` and `GET /accounts` return HTTP 200 `[]` for a real key and for a fake key. The
  collection cannot prove the key and cannot find Alex or Jordan.
- `GET /accounts/does-not-exist` returned HTTP 404 with an empty body when the key was invalid.
- A missing `key` returned HTTP 502 and `{"message":"Internal server error"}`.
- Account objects in the published model use `_id`, `type` (`Checking`, `Savings`, `Credit Card`),
  `nickname`, `rewards`, `balance`, `account_number`, and `customer_id`.

When no seeded id is configured, `healthCheck` is `degraded`, `liveCallVerified` is false, and
`fallbackReason` is `degraded: empty sandbox`. `listAccounts`, `readFinancialAccounts`,
`readActivity`, `getAccount`, and `transfer` then use the fixture and do not call the collection. A
configured id is read with `GET /customers/{id}` or `GET /accounts/{id}`. That probe sets
`connected` only when the body has `_id`.

Not verified with a seeded account:

- Purchase, deposit, and transfer response bodies. The Zod schemas follow the published field names.
  A live body that does not match falls back (reads) or becomes `unknown` (a transfer POST that
  already returned 2xx).
- That `POST /accounts/{id}/transfers` with `medium`, `payee_id`, `amount`, `transaction_date`, and
  `description` is still the current write shape.

`pnpm nessie:seed` creates Alex Morgan and Jordan Lee, plus checking and savings at the plan's
opening balances, when `NESSIE_API_KEY` is set. It writes `.nessie-sandbox.json` (gitignored, ids
only) and prints the env lines. A later run GETs those ids and does not POST again. Deleting the
file and running again creates another pair, because `GET /customers` stays empty. A failed GET of a
stored id, other than 404, does not create a duplicate. The script prints no key and exits 1 without
one. It does not run during `pnpm verify`.

Set `NESSIE_SEED_IDS_FILE=.nessie-sandbox.json`, or the `NESSIE_ALEX_*` and `NESSIE_JORDAN_*` ids
the script prints. `NESSIE_TEST_CUSTOMER_ID` and the two `NESSIE_TEST_*_ACCOUNT_ID` variables still
count as seeded ids.

## Alpaca market data

Alpaca is a market-data vendor, not a sponsor category. The adapter is read-only. It does not call a
trading host, an account route, or an order route.

`createAlpacaMarketAdapter` reads daily bars. `createMarketPricesAdapter().getPrices` stays cut and
still throws `ProviderCutError`.

| Item     | Value                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------- |
| Equities | `GET /v2/stocks/bars?symbols=…&timeframe=1Day&start=…&feed=iex&adjustment=all`                    |
| Crypto   | `GET /v1beta3/crypto/us/bars?symbols=BTC/USD,…&timeframe=1Day&start=…`                            |
| Auth     | Headers `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY`. The keys are not query parameters.           |
| Base     | `ALPACA_DATA_BASE_URL`, default `https://data.alpaca.markets`. A non-HTTPS value is ignored.      |
| Feed     | `ALPACA_STOCK_FEED`, default `iex`. IEX is not the consolidated tape. Crypto uses the `us` venue. |
| Gate     | `LIQUIDITY_ENABLE_LIVE_MARKET_DATA=true` and both keys non-empty. Anything else makes no request. |

`start` is always set. Without it, Alpaca returns only the current day's bars, which are empty on a
weekend. Equities look back 140 calendar days. Crypto looks back 100. Pages follow `next_page_token`
until it is absent, up to five pages. Non-positive closes are dropped. One UTC date keeps the later
bar.

A symbol is `live` only when its bars were parsed from an Alpaca body. `source` is then `alpaca`.
The result falls back to `provenance: "fixture"` and `source: "scenario"` when the gate is closed, a
key is missing, the attempt times out (2 seconds, 4 seconds for the venue including one retry), the
status is 4xx or 5xx, or the symbol comes back empty. A fixture row never uses `source: "alpaca"`.
`fallbackReason` names the cause and does not include a key or a response body.

Bars are cached in memory for 15 minutes. The key includes the session id, the feed, the symbol, and
`start`, so two demos do not share a window and a three-objective comparison does not repeat the
GET. After the window, a failed refresh returns the cached bars with `status: "stale"` and
`provenance: "live"`. A symbol that was never observed stays a fixture.

`POST /api/liquidation` calls this adapter on the server. Sale unit prices stay the holding's
fixture mark. Usable closes are passed to `marketMetrics`. Equity, ETF, and bond volatility uses
`sqrt(252)`. Crypto uses `sqrt(365)`. With the gate left false, no request is made and those metrics
stay on the fixture path.

`pnpm smoke:market` loads `.env` and `.env.local` and probes `AAPL` and `BTC/USD`. It prints status,
provenance, feed, bar counts, and annualized volatility. It does not print keys or bars. Exit 0 when
the gate is closed or both symbols are live. Exit 1 when the gate is open and a symbol fell back. It
is not part of `pnpm verify`. CI has no keys. Unit tests mock `fetch`.

## Cut providers

CRS, market prices, and FHFA have no fixture scores, quotes, or index points. `healthCheck` returns
`not_configured`. The operations throw `ProviderCutError` with code `NOT_CONFIGURED`. Daily bars are
the Alpaca adapter above, not `getPrices`.

## Smoke

`pnpm smoke:providers` loads `.env` and `.env.local` without printing them.

| Provider | Call                                                                 | Pass                                                       | Skip                                      |
| -------- | -------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- |
| Claude   | One short Messages request, `max_tokens` 32, no financial prompt     | HTTP 200 and a text block                                  | No `ANTHROPIC_API_KEY`, or mode `fixture` |
| CREAO    | `GET /api/v1/apps/{CREAO_AGENT_ID}/runs`                             | 200 and `{ runs, limit, offset }`. A run is not started.   | No `CREAO_API_KEY`, or mode `fixture`     |
| Nessie   | `GET /customers/{id}` when a seeded id is set, else `GET /customers` | A customer object with `_id`. An empty list is not a pass. | No `NESSIE_API_KEY`, or mode `fixture`    |

A missing `CREAO_AGENT_ID` with a key present fails the CREAO row and does not call the network. An
empty Nessie customer list fails with `degraded: empty sandbox`. Exit 0 when every row is `PASS` or
`SKIP`. Exit 1 when any row is `FAIL`. This script is not part of `pnpm verify`. Claude was verified
live: `claude-sonnet-5-5` and `POST /v1/messages` return 200. No adapter change.

Alpaca is not a row in that script. Use `pnpm smoke:market`.

## What Agent E wires

Method names and result types are unchanged: `createClaudeAdapter`, `createCreaoAdapter`,
`createNessieAdapter`, `startRecovery`, `getRecovery`, `healthCheck`, `listAccounts`, `getAccount`,
`transfer`, `readActivity`, and `readFinancialAccounts`. Behavior that did change:

- `DEFAULT_CREAO_BASE_URL` is now `https://agent.creao.ai`. `DEFAULT_CREAO_AGENT_ID` is no longer
  exported. A live CREAO call needs `CREAO_AGENT_ID` in the environment. An empty id stays on the
  fixture and does not call the old default.
- A CREAO run can be HTTP `completed` and still come back as `providerStatus: "failed"` with
  `provenance: "fixture"` and a `fallbackReason` that starts with `degraded:`. Keep treating that
  pair as not a finished sponsor run. `externalReference` is still the real run id.
- `proposedCandidateId` is set only when the proposal names an id from `approvedCandidateIds`. Any
  other id is omitted and recorded in `warnings`. The rest of the proposal is kept. A null id does
  not become CREAO's pick. `recommendedCandidateId` may be the engine's top approved id, with
  `recommendationSource: "engine"`. The panel labels that row "Engine pick".
- Nessie reads and `transfer` return the fixture, even in live mode, until a seeded customer or
  account id is configured. Empty `GET /customers` is `healthCheck` status `degraded` with
  `fallbackReason` `degraded: empty sandbox`, not `connected`.

Construct adapters on the server. Do not import them from a client component.

```ts
import { explanationFacts } from "@/lib/finance";
import { buildIncidentPacket, createClaudeAdapter } from "@/lib/agents";
import { createCreaoAdapter, createNessieAdapter } from "@/lib/providers";

const claude = createClaudeAdapter();
const creao = createCreaoAdapter();
const nessie = createNessieAdapter();
```

`POST /api/assistant`

1. Load the session plan and call `explanationFacts(decision, context)`.
2. Call `claude.explain({ message, planId, evidenceRefs: facts })`.
3. Copy `answer`, `evidenceRefs`, `modelStatus`, `requestId`, `provenance`, and `fallbackReason`
   onto `assistantResponseSchema`. Do not parse the answer into a `FundingPlan`.
4. Persist a provider run. `completed` is appropriate only when `provenance` is `live` and
   `modelStatus` is `completed`. A fixture explanation is not a completed sponsor run.

`POST /api/recovery` and `GET /api/recovery`

1. Build the packet with `buildIncidentPacket`. Do not put account numbers or keys in the summaries.
2. `startRecovery` returns quickly. Store `recoveryRunId`, `externalReference`, `provenance`, and
   `providerStatus`.
3. Poll `getRecovery` on a background path. Stop at `CREAO_BACKGROUND_BUDGET_MS`.
4. Ignore a result when `snapshotVersion` has moved.
5. Show `analysis` as investigation text. Recompute any candidate with `optimizeFunding`. Do not
   treat `provenance: "fixture"` or `providerStatus: "failed"` as a finished CREAO run.
6. Copy `provenance` and `fallbackReason` onto the recovery HTTP bodies.

`GET /api/providers/status`

1. Call `healthCheck` on each adapter. Claude's check does not spend a model call.
2. Copy `provenance`. `connected` and `liveCallVerified: true` only when the adapter says so.
3. The cut adapters stay `not_configured`.

Nessie reads and the approval gateway

1. `listAccounts` / `readFinancialAccounts(personaId)` / `readActivity(binding)`.
2. Keep `executionEnabled` false until a transfer result is `posted` with `provenance: "live"` and
   `providerReference` set. `unknown`, `pending`, `failed`, and every fixture result are not a
   posted payment.
3. Pass a fresh `idempotencyKey` on `transfer`. On `unknown`, do not call `transfer` again for that
   key until a read of `/accounts/{id}/transfers` has been done. The adapter already refuses to
   repeat a lost POST and will reuse a row whose description contains the key.
4. Map `readActivity` transactions into the session ledger only when `provenance` is `live`. Fixture
   transactions are labeled scenario data.

Provider-run rows stay in Convex. This layer does not write them. Do not store the raw body or the
key.
