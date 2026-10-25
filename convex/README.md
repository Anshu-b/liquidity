# Convex

Session-scoped storage for Liquidity. The Next.js handler computes plans in `lib/finance` and then
calls the mutations in this folder. This folder does not import `lib/finance`, does not call Claude,
CREAO, or Nessie, and does not store a session secret, an API key, or a raw provider body.

There is still no Convex deployment in the repository. `pnpm typecheck` and `pnpm verify` do not
need `CONVEX_DEPLOY_KEY`, `CONVEX_DEPLOYMENT`, or `NEXT_PUBLIC_CONVEX_URL`. Functions are registered
with `queryGeneric` and `mutationGeneric` from `convex/server`, so nothing imports
`convex/_generated`.

## How a caller proves who they are

`createDemoSession` is the only function that does not take a token. It draws a 256-bit token (64
lowercase hex characters), stores `SHA-256(token)` in `demoSessions.secretHash`, and returns the
token once. Later calls pass `sessionId` and `sessionToken`. The server hashes the token and
compares it to `secretHash` with a full-length compare. A missing session and a wrong token return
the same message, `Session token is not valid.`, and write no audit row. That keeps a guessed id
from appending to someone else's log.

A token that matches an expired session is different. The hash proved ownership, so a mutation
appends `session_expired` (`allowed: false`) and returns `UNAUTHENTICATED`. Queries cannot write, so
an expired query throws `ConvexError` with the same code and does not append. Sessions last 24 hours
(`SESSION_TTL_MS`).

The persona id is chosen only at create. Reset, clone, workspace, plans, work items, and scenario
events read `personaId` from the session row. A body field named `personaId` on a plan must match
that row or the write is `FORBIDDEN`. It is never the authorization scope.

Browser-origin `transitionWorkItem` forces the actor to `user` and rejects `execute` with reason
`BROWSER_EXECUTE`. Gateway-origin calls are how the Next handler records `system`, `creao`,
`gateway`, and `provider` steps. A caller who already holds the token can still pass
`origin: "gateway"`. The legal graph below still applies, so Claude cannot approve and a user cannot
execute. The route handler is expected to be the only mutation caller. The token in a query argument
is what makes a live subscription possible. See [Going live](#going-live).

## Reactivity

Every read exported here is a Convex query. Convex reruns a query when any document it read changes,
and pushes the new result to subscribers. There is no poll interval in this folder.

`getWorkspaceSnapshot` reads the session, the seed tables, plans, work items, audit events, scenario
events, and provider runs. Storing a plan, invalidating plans, injecting a scenario, or moving a
work item all write documents that query reads, so a subscriber sees the new plan or the new
work-item state on the next push.

`convex-test` runs the same functions in memory and checks the result of a later query. It does not
open a websocket. The subscription behavior is the Convex query runtime, which arrives with the
deployment below.

The UI lint rule still forbids `app/` and `components/` from importing `convex`. Agent E owns the
client that subscribes. A sketch that does not poll:

```ts
import { ConvexClient } from "convex/browser";
import { anyApi } from "convex/server";

const client = new ConvexClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
const unsubscribe = client.onUpdate(
  anyApi.workspace.getWorkspaceSnapshot,
  { sessionId, sessionToken },
  (snapshot) => {
    // snapshot.currentPlan and snapshot.workItems are current.
  },
);
```

Until `convex/_generated/api` exists, `anyApi` is the reference. After codegen, switch the reference
to `api` from that folder. The function names do not change.

## Tables and indexes

Every index starts with `sessionId`. The contract `id` is stored as `accountId`, `planId`,
`workItemId`, and the other specific columns because Convex already uses `_id`. Cents are integers.
Rates such as `apr` and `maxLtv` are decimal numbers (`0.095` is 9.5%).

| Table                    | What a row is                                                                                                                                                                                        | Indexes                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `demoSessions`           | One anonymous demo. `secretHash` is SHA-256 of the token. `snapshotVersion` is the compare-and-swap counter. `auditHead` is the latest audit `afterHash`. `expiresAt` is 24 hours after `createdAt`. | `by_session` (`sessionId`)                                                                                                                                              |
| `personas`               | Display header cloned from the seed. `fictional` is the literal `true`. `seedKey` is `alex:2026-10-24.1` or the Jordan equivalent.                                                                   | `by_session` (`sessionId`)                                                                                                                                              |
| `accounts`               | `FinancialAccount`. `executionEnabled` is stored false on clone.                                                                                                                                     | `by_session_and_persona` (`sessionId`, `personaId`)                                                                                                                     |
| `holdings`               | `Holding`, lots nested. `units` stays a decimal string.                                                                                                                                              | `by_session_and_account` (`sessionId`, `accountId`)                                                                                                                     |
| `properties`             | `Property`. Equity is not a cash column.                                                                                                                                                             | `by_session_and_persona` (`sessionId`, `personaId`)                                                                                                                     |
| `obligations`            | `Obligation`, ordered by due date inside the session.                                                                                                                                                | `by_session_and_due_date` (`sessionId`, `dueDate`)                                                                                                                      |
| `inflows`                | `Inflow`. `verified: false` is conditional cash.                                                                                                                                                     | `by_session_and_date` (`sessionId`, `expectedOn`)                                                                                                                       |
| `policies`               | One `Policy`. Floors are cents.                                                                                                                                                                      | `by_session` (`sessionId`)                                                                                                                                              |
| `transactions`           | `Transaction`. The Alex and Jordan seeds insert none. Opening balances stay on the accounts.                                                                                                         | `by_session_and_date` (`sessionId`, `bookedOn`)                                                                                                                         |
| `hypotheticalFacilities` | Educational facility. `eligibleForDueDateFeasibility` is the literal `false`. `scenarioOnly` is the literal `true`.                                                                                  | `by_session` (`sessionId`)                                                                                                                                              |
| `plans`                  | `FundingPlan` plus `forecast`, `snapshotVersion`, `selected`, and `invalidated`. Not deleted when a scenario changes.                                                                                | `by_session_and_version` (`sessionId`, `version`), `by_session_and_plan` (`sessionId`, `planId`), `by_session_and_snapshot` (`sessionId`, `snapshotVersion`)            |
| `workItems`              | Permissioned work. `lastCommand` and `lastAuditEventId` support idempotent replay.                                                                                                                   | `by_session_and_state` (`sessionId`, `state`), `by_session_and_idempotency_key` (`sessionId`, `idempotencyKey`), `by_session_and_work_item` (`sessionId`, `workItemId`) |
| `auditEvents`            | Append-only decision or denial. See [Audit integrity](#audit-integrity).                                                                                                                             | `by_session_and_timestamp` (`sessionId`, `timestamp`), `by_session_and_work_item` (`sessionId`, `workItemId`)                                                           |
| `providerRuns`           | One outbound attempt record. This table does not contain the response body.                                                                                                                          | `by_session_and_provider` (`sessionId`, `provider`), `by_session_and_run` (`sessionId`, `providerRunId`)                                                                |
| `scenarioEvents`         | An injected demo event. The paycheck date and the marks are not rewritten here.                                                                                                                      | `by_session` (`sessionId`)                                                                                                                                              |
| `snapshotVersions`       | History of the counter. The current integer also lives on `demoSessions`.                                                                                                                            | `by_session` (`sessionId`), `by_session_and_version` (`sessionId`, `version`)                                                                                           |

`hypotheticalFacilities` is not in the original collection list. The workspace contract returns
those facilities, and the seed is the only place they exist, so they have a session-scoped table.
`plans.snapshotVersion`, `plans.selected`, `demoSessions.auditHead`, `workItems.lastCommand`, and
`workItems.lastAuditEventId` are storage fields, not new contract types.

## Mutations and queries

There are no Convex actions. An action would be the place to call the network, and this folder does
not call the network. The Next handler calls the provider, then `startProviderRun` /
`finishProviderRun`.

Expected denials return `{ ok: false, code, message, auditEventId? }`. They do not throw. A throw
would roll the audit insert back with the rest of the mutation. `code` is `UNAUTHENTICATED`,
`FORBIDDEN`, `STALE_VERSION`, `INVALID_INPUT`, or `RATE_LIMITED`. Queries throw `ConvexError`
`{ code: "UNAUTHENTICATED", message }` when the token fails. `message` never includes the token.

### `sessions.createDemoSession` (mutation)

No token. Argument: `personaId` (`alex` or `jordan`).

Returns `{ ok: true, sessionId, sessionToken, personaId, snapshotVersion: 1, expiresAt }`.
`sessionToken` is the secret. Do not log the return value. `snapshotVersion` is a counter, not
cents. `expiresAt` is an ISO-8601 UTC timestamp 24 hours later.

Side effects: inserts the session at counter 1 with `auditHead` set to the genesis digest, inserts a
`snapshotVersions` row with reason `session_created`, clones the seed, appends audit event
`session_created`. If the seed cannot be cloned, the whole mutation rolls back.

### `sessions.readDemoSession` (query)

Arguments: `sessionId`, `sessionToken`.

Returns `{ sessionId, personaId, expiresAt, snapshotVersion, createdAt }`. Does not return
`secretHash` or the token.

Auth: hash check. Throws `UNAUTHENTICATED` on failure or expiry.

### `sessions.resetDemoSession` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`.

Success: `{ ok: true, sessionId, personaId, snapshotVersion, invalidatedPlanIds, auditEventId }`.
The new counter is the old one plus 1.

Auth: hash check. Stale counter: `STALE_VERSION`, an audit row, and no deleted seed. More than five
`session_reset` history rows in the last 60 seconds: `RATE_LIMITED`, an audit row, and no deleted
seed.

Side effects on success: deletes seed rows and scenario events, inserts a fresh clone of the
session's own persona, marks plans `invalidated` (does not delete them), leaves work items, audit,
and provider runs in place, appends snapshot history reason `session_reset`, appends audit
`session_reset`. Old work items keep their old `snapshotVersion`, so a later transition against them
is `STALE_WORK_ITEM`.

### `sessions.listSnapshotHistory` (query)

Arguments: `sessionId`, `sessionToken`.

Returns `{ version, reason, createdAt, forecastHash }[]` in index order. `forecastHash` is null when
the writer had none.

Auth: hash check.

### `personas.clonePersonaSeed` (mutation)

Arguments: `sessionId`, `sessionToken`. No persona argument.

Success when accounts already exist: `{ ok: true, alreadyCloned: true, personaId, snapshotVersion }`
and no write. Success when the session has no persona and no accounts:
`{ ok: true, alreadyCloned: false, personaId, snapshotVersion, auditEventId }` after inserting the
seed. A persona row with zero accounts returns `INVALID_INPUT` and deletes nothing. Reset is the
repair for a partial seed. This mutation does not bump the counter. Create and reset call the same
cloner inside their own transaction, so the normal path does not need this mutation.

Auth: hash check.

### `workspace.getWorkspaceSnapshot` (query)

Arguments: `sessionId`, `sessionToken`.

Returns the session's persona summary (`fictional: true`), accounts, holdings, properties,
obligations, inflows, one `policies` object, transactions, hypothetical facilities, `forecast` (the
selected plan's forecast, or `[]`), `currentPlan` (or `null`), work items, audit events,
`scenarioEvents`, `snapshotVersion`, `providerStatuses` for Claude, CREAO, and Nessie, and
`auditChainIntact`.

Contract ids are mapped back to `id` (`accountId` becomes `id`, and the same for the other tables).
`sessionId` is not copied onto domain objects that do not have it. `currentPlan` is the selected,
non-invalidated plan whose `snapshotVersion` equals the session counter. If several match, the
highest plan `version` wins.

`providerStatuses[].status` is `not_configured` when that provider has no run, `connected` only when
the latest run is `completed` and has `finishedAt` (`liveCallVerified: true` in that case only),
`failed` when the latest run failed, and `degraded` when it is pending or timed out. No row in this
table means the provider was called. The Next handler must not finish a run as `completed` unless a
real response arrived.

Auth: hash check. Throws if the persona or policy row is missing, which create always writes.

The HTTP `workspaceSnapshotSchema` does not include `scenarioEvents` or `auditChainIntact`. Agent E
copies the fields the HTTP schema requires and can pass `scenarioEvents` into the finance engine
separately. `policies` is the singular policy object the HTTP schema names `policies`.

### `plans.storeFundingPlan` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`, `plan`, optional `candidates`.
`plan` and each candidate use the `storedPlan` validator: contract plan fields, integer cents, and
`forecast`. Money fields are cents. `estimatedCostCents` may be null.

Success: `{ ok: true, planId, snapshotVersion, auditEventId }`. The counter is not incremented. The
plan is tied to the current counter.

Refusals, each with an audit row when the session authenticated: stale counter (`STALE_VERSION`),
`personaId` other than the session's (`FORBIDDEN`), `status: "executed"` (`FORBIDDEN`, reason
`EXECUTED_NOT_STORABLE`), a non-integer cent (`INVALID_INPUT`), or a plan id already stored
(`INVALID_INPUT`). Duplicate ids inside one call return `INVALID_INPUT` without an audit row because
nothing was ambiguous about the session.

Side effects on success: inserts one row per plan, `selected: true` only for `plan`,
`selected: false` for candidates, `invalidated: false`, `snapshotVersion` equal to the session
counter. Other selected plans at this same counter become `selected: false`. They are not deleted.

Auth: hash check.

### `plans.invalidatePlans` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`, optional `forecastHash`.

Success: `{ ok: true, snapshotVersion, invalidatedPlanIds, auditEventId }`. The counter increments
even when no plan was current, so an in-flight client cannot store against the old counter.

Stale counter: `STALE_VERSION`, an audit row, plans unchanged.

Side effects on success: sets `invalidated: true` and `selected: false` on plans that were not
already invalidated, appends snapshot history reason `plans_invalidated`, appends audit
`plans_invalidated`. Rows stay.

`injectScenarioEvent` already invalidates and bumps. Calling both for one user action bumps twice.

Auth: hash check.

### `actions.createWorkItem` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`, `title` (1–200 characters),
`obligationIds`, optional `planId`.

Success: `{ ok: true, workItemId, state: "NEW", snapshotVersion, auditEventId }`.

Stale counter: `STALE_VERSION` and an audit row, no item. Unknown `planId`: `INVALID_INPUT`, no
item. A secret-shaped title: `INVALID_INPUT`, no item.

Side effects on success: one `NEW` work item at the current snapshot counter, and audit
`work_item_created`.

Auth: hash check.

### `actions.transitionWorkItem` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`, `workItemId`, `command`, `actor`,
`origin` (`browser` or `gateway`), `idempotencyKey` (8–200 characters), optional `planId`, optional
`providerRunId`, optional `reason` (at most 280 characters).

Success: `{ ok: true, workItemId, state, auditEventId, idempotentReplay, snapshotVersion }`. `state`
is the destination of the legal edge, or the current state on replay.

The decision order is fixed:

1. Same idempotency key and same `lastCommand` on this item: return the stored state and
   `lastAuditEventId`. No new audit row. This still returns when the snapshot counter has moved.
2. Same key and a different command, or the same key already stored on a different item in this
   session: `INVALID_INPUT` / `IDEMPOTENCY_CONFLICT`, audit row, state unchanged.
3. `expectedSnapshotVersion` is not the session counter: `STALE_VERSION`, audit row, state
   unchanged.
4. The work item's own `snapshotVersion` is not the session counter: `STALE_VERSION` /
   `STALE_WORK_ITEM`, audit row, state unchanged.
5. `origin: "browser"` and `command: "execute"`: `FORBIDDEN` / `BROWSER_EXECUTE`, audit row, state
   unchanged. The actor stored on that audit row is `user`.
6. Actor `claude`: `FORBIDDEN` / `CLAUDE_CANNOT_ACT`.
7. `replan` without a non-invalidated plan of `planId` in this session: `INVALID_INPUT` /
   `REPLAN_REQUIRES_PLAN`.
8. Otherwise `nextWorkState` from `lib/contracts`. A null result is `FORBIDDEN` /
   `ILLEGAL_TRANSITION`, audit row, state unchanged. A destination patches `state`, `updatedAt`,
   `idempotencyKey`, `lastCommand`, and `lastAuditEventId`, and on `replan` also `planId`.

A missing work item in this session is `INVALID_INPUT` / `WORK_ITEM_NOT_FOUND` plus an audit row.
The lookup is indexed by this session only. A `providerRunId` that is not in this session is
`INVALID_INPUT` / `PROVIDER_RUN_NOT_FOUND` and does not change the item.

Auth: hash check. The actor argument is ignored when `origin` is `browser`.

### `audit.appendAuditEvent` (mutation)

Arguments: `sessionId`, `sessionToken`, `eventType`, `reasonCode`, `evidenceRefs`, optional
`workItemId`.

Success: `{ ok: true, auditEventId }`.

`eventType` must match `note_` plus lowercase letters, digits, or underscores. System event types
(`work_transition`, `plan_stored`, and the rest written by the other mutations) are rejected. The
actor is forced to `user`. A secret-shaped reason or evidence ref is `INVALID_INPUT` and is not
stored. The note still goes through the hash chain.

Auth: hash check.

### `audit.listAuditEvents` (query)

Arguments: `sessionId`, `sessionToken`.

Returns `{ events, chainIntact }`. `events` are `AuditEvent`-shaped, oldest first, including
`beforeHash` and `afterHash`. `chainIntact` is the result of recomputing the chain from genesis.

Auth: hash check.

### `providers.startProviderRun` (mutation)

Arguments: `sessionId`, `sessionToken`, `provider` (`claude`, `creao`, `nessie`, `crs`, `market`,
`fhfa`, or `auth0`), `operation`, `requestId`.

Success: `{ ok: true, providerRunId, status: "pending", auditEventId }`.

The status written here is only `pending`. `operation` and `requestId` are short labels, not URLs
and not response bodies. A secret-shaped value is `INVALID_INPUT` and nothing is stored. The demo
records Claude, CREAO, and Nessie. The wider union is there so a later adapter can store a run
without a schema change.

This mutation does not compare the snapshot counter. A run may still be in flight after a scenario
bump. The handler decides whether a late result is still relevant.

Auth: hash check.

### `providers.finishProviderRun` (mutation)

Arguments: `sessionId`, `sessionToken`, `providerRunId`, `status`, optional `externalReference`,
optional `errorCode`.

Success: `{ ok: true, providerRunId, status, idempotentReplay, auditEventId? }`. Replay omits
`auditEventId` and writes nothing.

`pending` as a finish status is refused. `completed` requires `externalReference`, or
`errorCode: "EMPTY_BODY"` when a real response had no provider id. `failed` and `timed_out` require
`errorCode`. A second finish with the same status and the same reference is a replay. A different
terminal status is `RUN_ALREADY_FINISHED`. Unknown run id is `PROVIDER_RUN_NOT_FOUND`. None of those
denials change a `pending` run into `completed`. `finishedAt` is the server clock.

Auth: hash check. No response body is stored.

### `scenarios.injectScenarioEvent` (mutation)

Arguments: `sessionId`, `sessionToken`, `expectedSnapshotVersion`, `event`.

Success: `{ ok: true, snapshotVersion, insertedEventId, invalidatedPlanIds, auditEventId }`.

`payroll_delayed` requires at least one unverified inflow in this session. Ishayu's seed (persona id
`jordan`) has a verified stipend and no unverified inflow, so that event is `INVALID_INPUT` /
`SCENARIO_INCOMPATIBLE`, an audit row is written, and the counter does not move. `market_drop_25pct`
requires at least one holding. `emergency_expense` and `reject_transfer` are accepted for either
persona. Counts come from the session's rows, not from a persona id in the body.

This mutation does not add eight days to a paycheck and does not multiply a mark by 0.75. It records
the event, invalidates plans, and bumps the counter. The handler reads `scenarioEvents` and applies
the event when it calls the finance engine. The recorded `snapshotVersion` on the event is the
counter after the bump.

Stale counter: `STALE_VERSION`, audit row, no event, plans unchanged.

Auth: hash check.

### `scenarios.listScenarioEvents` (query)

Arguments: `sessionId`, `sessionToken`.

Returns `{ id, event, snapshotVersion, insertedAt }[]`.

Auth: hash check. The same rows are on `getWorkspaceSnapshot` as `scenarioEvents`.

## Work-item state machine

`decideWorkTransition` calls `nextWorkState` and `isLegalWorkTransition`. Both read
`LEGAL_WORK_TRANSITIONS` in `lib/contracts/work.ts`. The edges are not copied into a second array.
`lib/contracts/work.ts` and `lib/contracts/common.ts` import their siblings with relative paths so
the Convex bundler can follow them. That is the only contract edit in this change. The types are
unchanged.

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> PROPOSED: propose / system or creao
  PROPOSED --> NEEDS_INFO: request_details / system or creao
  NEEDS_INFO --> PROPOSED: answer / user
  PROPOSED --> APPROVED: approve / user
  APPROVED --> EXECUTING: execute / gateway
  EXECUTING --> POSTED: sandbox_provider_confirmed / gateway or provider
  EXECUTING --> FAILED: error / gateway or provider
  FAILED --> PROPOSED: replan / system
  PROPOSED --> REJECTED: reject / user
  REJECTED --> PROPOSED: replan / system
  PROPOSED --> CANCELLED: cancel / user
```

Claude is not on the diagram. `CANCELLED` has no exit. `replan` requires a new non-invalidated
`planId` and stores that id on the item. It does not edit the failed plan row. Browser `execute` is
rejected before the diagram is consulted.

A gateway `propose` from `NEW` is the path that makes a system proposal visible. The browser can
then `approve`, `reject`, `cancel`, or `answer`. The handler passes `origin: "gateway"` for
`execute`, `sandbox_provider_confirmed`, `error`, and `replan`.

## Audit integrity

Each session has a hash chain.

1. The genesis digest is `SHA-256("liquidity-audit-v1\n" + sessionId)`. It is stored as
   `demoSessions.auditHead` before the first event. It is not itself an audit row.
2. Every append sets `beforeHash` to the current `auditHead` and `afterHash` to
   `SHA-256(beforeHash + "\n" + canonicalBody)`.
3. The canonical body is JSON with sorted keys. It covers session id, audit id, timestamp, actor,
   event type, optional work item id, `allowed`, reason code, evidence refs, optional provider run
   id, and delta. The hashes are not inside the body they protect. Delta key order does not change
   the digest.
4. The append patches `auditHead` to `afterHash`. Two mutations that append at once both read and
   write the session row, so Convex optimistic concurrency retries one of them. The retry reads the
   new head. The chain stays linear.
5. `verifyAuditChain` recomputes that walk from genesis. `listAuditEvents` and
   `getWorkspaceSnapshot` return `chainIntact` / `auditChainIntact`. A changed field, a swapped
   `beforeHash`, or a gap makes the check fail.
6. No mutation deletes an audit row, a plan row, or a work item. Reset replaces balances by deleting
   seed rows and inserting the canonical seed. Plans are marked `invalidated`. Reversal of a
   decision is a later event.
7. A denied transition appends `allowed: false` and does not patch the work item. The mutation
   returns the denial instead of throwing, which is what commits the audit row. A wrong token does
   not append, because that write would land on a session the caller does not hold.
8. `appendAuditEvent` cannot write `work_transition` or the other reserved event types, and it
   cannot choose an actor other than `user`. A delta, reason, or title that matches a credential
   pattern (`sessionToken`, `sk-ant-`, `Bearer`, `CONVEX_DEPLOY`, and the same family) throws or
   returns `INVALID_INPUT` before insert. The throw path rolls the mutation back, so a secret is not
   stored and the work item is not patched.
9. Timestamps come from the server clock. The client does not supply `createdAt` for sessions, audit
   rows, or provider runs.

The chain detects a changed or reordered export. It is not a signature from a bank, and it does not
survive someone with direct database credentials who rewrites `auditHead` and every later hash
together. The functions in this folder never do that.

## Compare-and-swap

`demoSessions.snapshotVersion` is the current counter. `snapshotVersions` is the history. A mutating
call that takes `expectedSnapshotVersion` reads the counter and continues only when it is equal. The
check and the write are one mutation, not a read in the browser followed by a later write.

The counter increments on create (the row is inserted at 1), reset, `invalidatePlans`, and
`injectScenarioEvent`. It does not increment on `storeFundingPlan`, `createWorkItem`, or a work-item
transition. Those writes belong to the current snapshot. After a bump, a client still holding the
old number gets `STALE_VERSION`, an audit row, and no balance change.

`compareSnapshotVersion` rejects a mismatch, a negative number, a fraction, and a value outside the
safe-integer range. The plan and reset mutations use the same equality rule.

## Seed clone

`convex/seeds.ts` reads `data/demo/alex.json` and `data/demo/jordan.json` directly. It does not
import `lib/demo`. `executionEnabled` is forced false even if a caller passes true. `origin` must be
`scenario` or `manual_demo`. `nessie_sandbox`, `public_market_data`, `crs_test`, and `fhfa_index`
throw `SeedError`, and the mutation rolls back. The schema version on the JSON must equal
`CONTRACT_SCHEMA_VERSION`.

Account cents, Jordan's `creditTerms.maxLtv` of `0.5`, lot basis, and the HELOC disclosure
`Not an existing facility—requires application` are copied. They are not recomputed.

## Tests

`pnpm test` runs:

- `tests/convex/versionGuard.test.ts` for compare-and-swap and the reset rate limit.
- `tests/convex/transitionGuard.test.ts` for every state, command, and actor against
  `LEGAL_WORK_TRANSITIONS`, plus browser execute, stale versions, replay, and replan.
- `tests/convex/auditChain.test.ts` for the genesis link, tamper detection, canonical delta order,
  and secret rejection.
- `tests/convex/seedAndScenario.test.ts` for the Alex and Jordan clone, live-origin rejection,
  scenario compatibility, integer cents, and provider-run finish rules.
- `tests/convex/functions.convex.test.ts` for the registered functions on `convex-test`. That
  harness uses `defineTestApp` and does not need `convex/_generated`, a deploy key, or a network
  call. It covers the token round trip, cross-session reads, a stale plan write, reset, an audited
  illegal transition, a legal propose, Jordan's rejected payroll delay, and a Nessie run that
  becomes `connected` only after `finishProviderRun`.

## Going live

Do not deploy until the owner says so in writing. `docs/DEPLOY.md` is still the gate. The steps
below are what to run once a deployment exists. They are not permission to run them now.

### What you add

| Variable                 | Where it lives                                                                      | What it is                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `CONVEX_DEPLOY_KEY`      | Vercel (or CI) secret store. Never `NEXT_PUBLIC_`.                                  | Production deploy key from the Convex dashboard, Project Settings, Deploy Keys. Authorizes `convex deploy` to push this folder. |
| `CONVEX_DEPLOYMENT`      | `.env.local` only, written by `npx convex dev`.                                     | CLI name such as `dev:happy-animal-123`. Not a secret URL. Gitignored because `.env.*` is gitignored.                           |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` for local dev. Injected by `convex deploy --cmd` during a cloud build. | Deployment URL, for example `https://happy-animal-123.convex.cloud`. The client bundle may contain it. It is not a key.         |

Create a new Convex project for production. Do not point the key at a personal dev deployment that
already has experiments in it.

### Local, after the owner has a Convex account

```bash
npx convex dev
```

The CLI logs in, writes `.env.local`, creates `convex/_generated`, and pushes `convex/schema.ts`
plus every function module. Leave `.env.local` uncommitted. This code does not import `_generated`.
You can keep using `anyApi` from `convex/server`, or switch call sites outside this folder to the
generated `api` after codegen. `npx convex codegen` alone still expects `CONVEX_DEPLOYMENT` in the
environment. It is not an offline command, and CI does not run it.

`npx convex dev --once` pushes once and exits. Use that when you want a dev deployment without a
watch process.

### Cloud build

The Convex-plus-Next order for the installed `convex@1.48.0` is: deploy functions first, then build
Next, with the deployment URL injected into the build.

Vercel project settings:

- Install command: `pnpm install`
- Build command: `npx convex deploy --cmd 'pnpm build'`
- Node.js 22
- Environment: `CONVEX_DEPLOY_KEY` set to the production deploy key

What that command does, in order:

1. Reads `CONVEX_DEPLOY_KEY`. Without it, the command fails before the Next build. The key is not
   echoed.
2. Bundles this folder with esbuild. Relative imports into `lib/contracts/work.ts` and
   `data/demo/*.json` are included. `@/` paths are not resolved by that bundler, which is why the
   work-item module uses relative imports.
3. Pushes the schema and the modules that export `isQuery` or `isMutation` functions. Helper files
   under `convex/lib` that only export plain functions are bundled as dependencies. They are not
   public endpoints.
4. Sets `NEXT_PUBLIC_CONVEX_URL` for the child process only.
5. Runs `pnpm build`, which runs `next build`. A later client that reads `NEXT_PUBLIC_CONVEX_URL`
   receives the production URL.

Preview deployments use a preview deploy key if the Convex Vercel integration is connected.
Production uses the production key. The dashboard shows which deployment received the push.

Confirm the build log does not print `CONVEX_DEPLOY_KEY`. After the URL exists, search the built
client output for `CONVEX_DEPLOY_KEY`, `sk-`, and `DEMO_SESSION_SECRET`. None of those belong in the
client. `NEXT_PUBLIC_CONVEX_URL` will be there. That is expected.

### Calling the functions from the Next handler

Server-side, one-shot:

```ts
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
const created = await convex.mutation(anyApi.sessions.createDemoSession, {
  personaId: "alex",
});
```

Put `created.sessionToken` in the `liquidity_demo` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in
production). Pass the same token as `sessionToken` on later mutations. Map `ok: false` codes to HTTP
with `API_ERROR_HTTP_STATUS` in `lib/contracts/errors.ts`: 401, 403, 409, 400, and 429. Do not put
`sessionToken` in the JSON body the browser sees if the cookie is the credential. A live
subscription is the exception, and it needs the token in the subscriber. Prefer the cookie for
mutations and a subscription only where the UI must move without a refresh.

`ConvexHttpClient.query` is a single read. It does not subscribe. Use `ConvexClient.onUpdate` in the
browser for the live workspace.

### First push

This schema has never been deployed, so the first `convex deploy` creates every table. Later changes
need to stay compatible with the previous Vercel deployment or the rollback in `docs/DEPLOY.md`
needs a data plan. Do not delete production audit rows to fix a demo.

### What stays offline

`pnpm verify` stays green with an empty environment. `convex-test` is a dev dependency and does not
contact Convex. Do not add a CI step that runs `convex deploy`.
