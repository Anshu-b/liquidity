# Architecture

Liquidity is a small Next.js app in front of a pure finance engine, a Convex database, and a handful
of server-side provider adapters. This document describes the target system and then says, plainly,
which parts of it exist in the scaffold.

The product specification, including the original diagram, is `docs/PLAN.md`. File ownership is
`docs/PARALLEL_WORK.md`. Types are `docs/CONTRACTS.md`.

## What the system is for

A person has cash, a card bill, and sometimes investments. A payment can be affordable on paper and
still force a bad sale or a missed reserve if the accounts are not looked at together. Liquidity
builds a funding plan for a dated obligation, shows the cost and the constraints, and asks before
anything moves. When an expected paycheck disappears, the old plan is invalidated and a new one is
computed. The dollar math is deterministic. Models explain. A person approves. A gateway executes.

Two scenarios are the product:

- **Alex Morgan** (`/demo`, Autopilot). Month-to-month bills, a conditional paycheck, a checking
  floor, and a savings floor. The published results are $1,519 of savings if the paycheck is on
  time, $3,709 if it is late, and a $625 top-up that has to settle before October 29.
- **Ishayu** (Capital Studio, `/demo?studio=ishayu`; `jordan` is an alias). A $40,000 spring tuition
  bill due in 60 days, short-term lots, a fictional approved securities-backed line at 9.5%, and
  family-home equity that is not cash. The internal persona id stays `jordan`.

## Target shape

```mermaid
flowchart TB
  subgraph Pages[Three Next.js pages]
    LAND["/ landing"]
    DEMO["/demo Autopilot, Capital Studio, Activity, Ask"]
    HOW["/how-built"]
  end

  subgraph UI[Browser]
    PRIMS["components/ui primitives"]
    PANELS["feature panels"]
  end

  subgraph BFF[Next.js route handlers, server only]
    SESSION["session cookie"]
    API["/api/workspace, scenarios, plan, actions"]
    AGENTS["/api/assistant, recovery, providers/status"]
  end

  subgraph Engine[lib/finance pure TypeScript]
    PROJECT["project daily balances"]
    OPT["enumerate and rank plans"]
  end

  subgraph DB[Convex]
    ROWS["session-scoped rows"]
    LOG["append-only audit"]
  end

  subgraph External[Real APIs, never impersonated]
    CLAUDE["Claude, explain only"]
    CREAO["CREAO recovery investigator"]
    NESSIE["Nessie sandbox"]
  end

  LAND --> PRIMS
  DEMO --> PANELS
  HOW --> PRIMS
  PANELS --> API
  API --> SESSION
  API --> PROJECT
  PROJECT --> OPT
  API --> ROWS
  ROWS --> LOG
  AGENTS --> CLAUDE
  AGENTS --> CREAO
  AGENTS --> NESSIE
  AGENTS --> ROWS
```

The browser never holds a Convex admin credential and never calls Claude, CREAO, or Nessie. It talks
to same-origin route handlers. Those handlers check the session, validate the body with Zod, call
the pure engine, and persist through Convex mutations. Provider adapters run on the server. If a
credential is missing, the adapter is disabled and the UI says so. The engine still runs on the
fictional seed.

### Request path for a plan

1. The browser sends `POST /api/plan` with obligation ids, a horizon of 60 or 180, and
   `expectedSnapshotVersion`. The cookie rides along. The body does not name a persona.
2. The handler verifies the cookie secret against the stored hash and loads only that session's
   rows.
3. If `expectedSnapshotVersion` is not the current counter, the handler writes a denial audit event
   when it can do so safely and returns HTTP 409. It does not change balances.
4. The handler calls `optimizeFunding` in `lib/finance` with the snapshot. That function does not
   read the clock, the network, or the oracle files.
5. The handler stores the plan and the forecast in the same Convex mutation that checks the version
   again.
6. The response is `createPlanResponseSchema`: the plan, the other candidates, the forecast, the
   excluded instruments, and a `requestId`. No money has moved.

### Request path for an approval

1. `POST /api/actions` carries a work item id, an action, a snapshot version, and an idempotency
   key.
2. The actor is the session, not a field in the body. A browser that sends `execute` receives 403.
   Only gateway code may execute, and only after the work item is `APPROVED`.
3. The mutation checks `LEGAL_WORK_TRANSITIONS`, the version, and the idempotency key. A repeat of
   the same key returns the original result.
4. The work-item update and the audit event commit together. A denied transition still appends an
   audit event when that write cannot leak another session.
5. Execution against Nessie happens only after approval, only for a sandbox account that was really
   read, and only with an idempotency key. If the HTTP response is lost, the status stays unknown
   and the transfer is not retried blindly.

### Forecast lanes

The projector emits two lanes for every day. The protected lane ignores inflows with
`verified: false`. The conditional lane includes them and every plan that spends them is
`conditional`, not `ready`. Safe-to-spend, when Agent A implements it, uses the protected lane only.
The scaffold does not publish a safe-to-spend number.

### Work-item states

```text
NEW --propose system|creao--> PROPOSED
PROPOSED --request_details system|creao--> NEEDS_INFO --answer user--> PROPOSED
PROPOSED --approve user--> APPROVED --execute gateway--> EXECUTING
EXECUTING --sandbox_provider_confirmed gateway|provider--> POSTED
EXECUTING --error gateway|provider--> FAILED --replan system--> PROPOSED
PROPOSED --reject user--> REJECTED --replan system--> PROPOSED
PROPOSED --cancel user--> CANCELLED
```

Claude is not on this graph. CREAO may propose a recovery. The engine recomputes any candidate CREAO
names before it can be approved. Rows are not deleted. Replan stores a new plan version.

## What the scaffold contains

| Piece                                                | State                                                                                    |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Next.js App Router, three routes                     | Real pages. Placeholder content. Tokens and primitives are real.                         |
| `lib/contracts`                                      | Real Zod schemas, branded cents, the transition graph, API payloads, adapter interfaces. |
| `data/demo`, `lib/demo`                              | Real fixtures. Alex and Jordan parse, and the oracle identities re-check.                |
| `components/ui`                                      | Real Button, ButtonLink, Card, Badge, MoneyAmount, StatusPill.                           |
| `lib/finance`                                        | Signatures only. Every function throws.                                                  |
| `convex/schema.ts`                                   | Real `defineSchema`. No deployment, no generated client, no queries.                     |
| `convex/*.ts` function files                         | Names and rules. Not registered functions.                                               |
| `lib/auth`, `lib/api`, `lib/agents`, `lib/providers` | Factories that throw.                                                                    |
| `app/api`                                            | No routes. README only.                                                                  |
| Sponsor calls                                        | None. Status on `/how-built` is "Not configured".                                        |

`pnpm dev` does not read Convex, and the typecheck does not need `NEXT_PUBLIC_CONVEX_URL`. Importing
the finance stubs from a page would throw if a page called them. The pages do not call them. `/demo`
renders the oracle JSON through `MoneyAmount`.

## Module boundaries

```text
components, app pages
  may import     components/ui, lib/contracts, lib/demo
  must not       convex, lib/finance, lib/providers, lib/agents, lib/auth

lib/finance
  may import     lib/contracts, other lib/finance files
  must not       react, next, convex, providers, agents, demo, data, node:fs, network

lib/contracts
  may import     zod, other lib/contracts files
  must not       finance, demo, react, convex, providers

lib/providers, lib/agents
  may import     lib/contracts
  must not       finance, demo, react, convex, components

convex
  may import     convex packages, and later ../lib/contracts
  must not       lib/finance, react, next, components, lib/demo

app/api later, lib/auth, lib/api
  may import     contracts, and the server may call finance, convex, and adapters
  must not       be imported by lib/finance or by a client component
```

ESLint encodes these rules in `eslint.config.mjs`. A relative import such as `../providers` from
`lib/finance` is banned as well as the `@/` form. The rule is not a proof against every dynamic
import. Reviews should still reject a finance file that opens a socket.

The finance engine must not import `lib/demo`. Tests pass a `PersonaSeed` in. The oracle files are
the grading key. If the engine imported them, it could return the answer without computing it.

## Data flow for the seed

```text
data/demo/alex.json  --personaSeedSchema.parse-->  alexPersona
data/demo/alex.expected.json --alexOracleSchema.parse--> alexOracle
assertAlexOracle(alexPersona, alexOracle)  re-adds the plan's cents
```

`lib/demo/personas.ts` parses on import. A bad fixture fails the process instead of rendering a
half-valid person. `invalid-ingestion.json` is not parsed on import. The fixture test expects
`safeParse` to fail.

Convex, once Agent B implements cloning, copies a validated seed into rows stamped with `sessionId`.
It does not relabel `origin: "scenario"` as `nessie_sandbox`.

## Time and money

- Cents are safe integers. Formatting splits the integer. It does not divide by 100 in floating
  point and then round.
- Annual rates are fractions in `0..1`. `annualRate(9.5)` throws.
- `2026-10-24` is the demo's as-of date. Business-day walks belong to `lib/finance/dates.ts`, which
  is still a stub. The oracle stores October 29 and October 27 as data from the plan. The scaffold
  does not recompute them, so a wrong holiday list cannot silently change the fixture.

## Failure behavior the later phases have to keep

- Invalid JSON body: 400 `INVALID_INPUT`.
- Missing or expired session: 401 `UNAUTHENTICATED`.
- Policy denial, including browser `execute`: 403 `FORBIDDEN`.
- Stale `expectedSnapshotVersion`: 409 `STALE_VERSION`.
- Rate limit: 429 `RATE_LIMITED`.
- Provider failure: 502 or 503. The plan stays on the last real result and is marked stale. It is
  not replaced with a fake success.
- `apiErrorBody` refuses a message that looks like a secret. Callers still must not put raw
  financial documents in the message.

## What is not in the diagram

Auth0 is optional and is not on the path to `/demo`. CRS, market prices, and FHFA are optional
adapters with interfaces and no data files. Figma and Notability are submission artifacts, not
runtime services. There is no CSV upload, no background cron, and no real-time Convex subscription
in the hackathon MVP. The plan allows a refresh plus a short poll while a run is active. Do not
describe that as streaming.
