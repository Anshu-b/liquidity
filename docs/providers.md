# Provider adapters

Agent D owns this layer. Agent E wires it into `app/api`. The UI must not import it.

Deterministic money stays in `@/lib/finance`. These modules call sponsors, validate the JSON, and
label every result `live` or `fixture`. A fixture is not a sponsor response.

## Layout

| Path                                           | Role                                                                  |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `lib/providers/registry.ts`                    | `createProviderRegistry()` builds every adapter from one environment. |
| `lib/providers/http.ts`                        | 8 second budget, one retry, errors that omit the URL and the body.    |
| `lib/providers/mode.ts`                        | `LIQUIDITY_PROVIDER_MODE` plus the presence of a key.                 |
| `lib/providers/nessie/`                        | Capital One Nessie sandbox. Read accounts, purchases, and deposits.   |
| `lib/providers/creao/`                         | CREAO Recovery Investigator on `/v2` only.                            |
| `lib/providers/crs/`, `marketPrices/`, `fhfa/` | Cut. They report `not_configured` and throw.                          |
| `lib/agents/explainer/`                        | Claude explainer. Facts in, citation-checked prose out.               |
| `lib/agents/recovery.ts`                       | `buildIncidentPacket`. It does not invent summaries.                  |
| `lib/providers/nessie/seed.ts`                 | Optional sandbox seed for Alex and Jordan.                            |
| `scripts/smoke-providers.ts`                   | `pnpm smoke:providers`. Live calls only when keys exist.              |

`createClaudeAdapter` is exported from `@/lib/agents` and `@/lib/agents/explainer`.
`createCreaoAdapter` is exported from `@/lib/providers/creao` and `@/lib/agents`.
`createNessieAdapter` is exported from `@/lib/providers`.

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

| Call                                        | Retry                                                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Claude `explain`, Nessie reads, CREAO `GET` | Once, on a dropped connection, a timeout that still has budget, or 429/502/503 (Claude also 500 and 529).                   |
| Nessie `POST /transfers`                    | Never. A lost response is `status: "unknown"`. The write is not sent again.                                                 |
| CREAO `POST /v2/runs`                       | Once on 429 or 503 only. The 503 page says the run was not dispatched. A timeout is not repeated, and `/v1` is never tried. |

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

`healthCheck` does not call Anthropic. It stays `degraded` until `explain` returns `live` in that
process, then `connected` and `liveCallVerified: true`.

## CREAO Recovery Investigator

Public docs used on 2026-10-24: [Developer Platform](https://developer.creao.ai/docs),
[quickstart](https://developer.creao.ai/docs/get-started/quickstart),
[authentication](https://developer.creao.ai/docs/get-started/authentication),
[hosted agents](https://developer.creao.ai/docs/hosted-agents),
[webhooks](https://developer.creao.ai/docs/operate/webhooks),
[errors](https://developer.creao.ai/docs/operate/errors).

| Item     | Value                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| Base URL | `https://developer.creao.ai` (`CREAO_API_BASE_URL` may replace the origin; a path such as `/v1` is stripped) |
| Auth     | `Authorization: Bearer`. The key is not a query parameter.                                                   |
| Agent    | `CREAO_AGENT_ID`, or `dddee649-9517-4da1-9f1b-86acefb366b3` when that variable is empty                      |
| Probe    | `GET /v2/me` → `{ projectId, keyId }`                                                                        |
| Start    | `POST /v2/runs` with `{ agent_id, input }`. Documented success is HTTP 202 and `run_id`.                     |
| Poll     | `GET /v2/runs/{run_id}`                                                                                      |

`input` is the incident packet plus a fixed `task` sentence that says not to move money.
`buildIncidentPacket` checks for credential-shaped text and does not add bank ids.

The adapter stores runs in memory for the process. `getRecovery` polls once. It does not loop for 45
seconds. Agent E should wait `CREAO_POLL_CAP_MS` between polls and stop at
`CREAO_BACKGROUND_BUDGET_MS`, without blocking the UI.

`cancelled` from CREAO is stored as `failed`. `completed` is returned only when the live body parsed
and `provenance` is `live`. The adapter does not read a candidate id out of the prose. Agent E
recomputes any plan with the finance engine.

A start that fails before a run id exists returns the fixture note: `providerStatus: "failed"`,
`provenance: "fixture"`, analysis that quotes the packet. That is not a completed CREAO run. A poll
timeout after a run id exists stays `provenance: "live"` and `providerStatus: "timed_out"` so the
external reference is not thrown away.

### Verified from public docs, not from a live call

This environment had no `CREAO_API_KEY`. Nothing here was confirmed against the owner's project.

Verified from the docs pages above:

- Origin, Bearer auth, `GET /v2/me` body (`projectId`, `keyId`).
- `POST /v2/runs` returns 202 with `run_id` and `conversation_id` for a general-agent example.
- Hosted agents are started by passing `agent_id` on that same route.
- `GET /v2/runs/{run_id}` is the poll.
- The run object is described as snake_case. The webhook example is camelCase and shows
  `result.text`.
- Error envelope `{ error: "CODE" }` and the published codes, including 503 "not dispatched".
- `/v1` keys and routes do not authenticate `/v2`.

Not verified with a credential:

- That agent `dddee649-9517-4da1-9f1b-86acefb366b3` belongs to the owner's `/v2` project. A hosted
  id from `agent.creao.ai` is `AGENT_NOT_FOUND` on `/v2` unless it was created in that project. The
  docs also say a hosted id opened in `agent.creao.ai` is not found.
- The exact `GET /v2/runs/{run_id}` JSON, including whether `result.text` is present there. The
  client accepts snake_case and the camelCase aliases `runId` and `chatText`.
- Whether the Recovery Investigator's saved input schema uses these packet keys or different ones.
- A completed run, a share URL, and `webhook_url`.
- `GET /v2/agents/{agent_id}` body shape. The smoke probe only checks HTTP 200 and a JSON object.

If `/v2` rejects the call, the fixture path still returns. The client does not try
`developer.creao.ai/v1` or `agent.creao.ai/api/v1`.

## Nessie

Docs UI: [nessieisreal.com/docs](https://nessieisreal.com/docs) and
[prod.nessieisreal.com/docs](https://prod.nessieisreal.com/docs). The API host that answered on
2026-10-24 is `https://api.nessieisreal.com`. Override with `NESSIE_BASE_URL`. The key is the `key`
query parameter. Enterprise routes are not called.

| Method | Path                                      | Use                                         |
| ------ | ----------------------------------------- | ------------------------------------------- |
| GET    | `/accounts` or `/customers/{id}/accounts` | `listAccounts`, `readFinancialAccounts`     |
| GET    | `/accounts/{id}`                          | `getAccount` and transfer read-back         |
| GET    | `/accounts/{id}/purchases`                | `readActivity`                              |
| GET    | `/accounts/{id}/deposits`                 | `readActivity`                              |
| GET    | `/accounts/{id}/transfers`                | Find `[idempotencyKey]` before a write      |
| POST   | `/accounts/{id}/transfers`                | Sandbox transfer. Not used in fixture mode. |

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

### Verified without a valid key, on 2026-10-24

- `https://api.nessieisreal.com/customers?key=invalid` and `/accounts?key=invalid` returned HTTP 200
  and `[]`.
- `GET /accounts/does-not-exist?key=invalid` returned HTTP 404 with an empty body.
- The same paths without `key` returned HTTP 502 and `{"message":"Internal server error"}`.
- Account objects in the published model use `_id`, `type` (`Checking`, `Savings`, `Credit Card`),
  `nickname`, `rewards`, `balance`, `account_number`, and `customer_id`.

Not verified with a valid key:

- Whether a real key returns 401 or another empty list. Because an invalid key returned `[]`, health
  stays `degraded` and `liveCallVerified: false` when the customer list is empty. A non-empty list,
  or `GET /customers/{NESSIE_TEST_CUSTOMER_ID}` with an `_id`, sets `connected`.
- Purchase, deposit, and transfer response bodies. The Zod schemas follow the published field names.
  A live body that does not match falls back (reads) or becomes `unknown` (a transfer POST that
  already returned 2xx).
- That `POST /accounts/{id}/transfers` with `medium`, `payee_id`, `amount`, `transaction_date`, and
  `description` is still the current write shape.

`pnpm nessie:seed` creates Alex Morgan and Jordan Lee, plus checking and savings at the plan's
opening balances, when `NESSIE_API_KEY` is set. It lists customers first and skips nicknames that
already exist. If the list call fails it does not create another copy. It prints ids and exits 1
without a key. It does not run during `pnpm verify`.

## Cut providers

CRS, market prices, and FHFA have no fixture scores, quotes, or index points. `healthCheck` returns
`not_configured`. The operations throw `ProviderCutError` with code `NOT_CONFIGURED`.

## Smoke

`pnpm smoke:providers` loads `.env` and `.env.local` without printing them.

| Provider | Call                                                             | Pass                                                       | Skip                                      |
| -------- | ---------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- |
| Claude   | One short Messages request, `max_tokens` 32, no financial prompt | HTTP 200 and a text block                                  | No `ANTHROPIC_API_KEY`, or mode `fixture` |
| CREAO    | `GET /v2/me` and `GET /v2/agents/{id}`                           | Both succeed. A recovery run is not started.               | No `CREAO_API_KEY`, or mode `fixture`     |
| Nessie   | `GET /customers` or the test customer                            | A non-empty customer list, or a customer object with `_id` | No `NESSIE_API_KEY`, or mode `fixture`    |

An empty Nessie customer list is a fail. It does not prove the key. Exit 0 when every row is `PASS`
or `SKIP`. Exit 1 when any row is `FAIL`. This script is not part of `pnpm verify`.

## What Agent E wires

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
