# Parallel work

This scaffold is the shared foundation. After it merges, other agents build features in parallel.
They do not edit each other's files, and they do not redefine a shared type inside a feature folder.

A change to a shared contract is its own pull request. It updates `lib/contracts`, the Convex
validators when the stored shape changes, the fixtures when an oracle changes, `docs/CONTRACTS.md`,
and `docs/DECISIONS.md` if the meaning changed. Feature branches rebase onto that PR. They do not
smuggle the type change into a UI or engine diff.

## Shared, contract pull request only

These files are the agreement. Do not edit them in a feature PR.

| Path                                                                              | Why it is shared                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `lib/contracts/**`                                                                | Every domain type, Zod schema, API payload, and adapter interface. |
| `components/ui/**`                                                                | Button, ButtonLink, Card, Badge, MoneyAmount, StatusPill.          |
| `app/globals.css`                                                                 | Token names and values.                                            |
| `app/layout.tsx`                                                                  | Fonts, skip link, footer disclaimer.                               |
| `data/demo/**`                                                                    | Alex and Jordan inputs and oracles.                                |
| `lib/demo/**`                                                                     | Loaders and the identity checks.                                   |
| `data/testing/edge-cases.json`                                                    | The T01–T12 catalog. Ids are frozen.                               |
| `data/testing/invalid-ingestion.json`                                             | The ingestion rejection fixture.                                   |
| `tests/contracts/**`, `tests/fixtures/**`                                         | Tests that lock the contract and the oracles.                      |
| `docs/PLAN.md`, `docs/CONTRACTS.md`, `docs/DECISIONS.md`, `docs/PARALLEL_WORK.md` | The written agreement.                                             |
| `.env.example`                                                                    | The variable list. Values stay empty.                              |
| `eslint.config.mjs`                                                               | The import boundaries.                                             |
| `scripts/validate-seeds.ts`                                                       | The seed gate.                                                     |

Token **names** are frozen. A new token is a contract change. Agent C does not recolor `--forest`
inside a component with a hex value.

## Agent A — finance engine

**Owns**

- `lib/finance/**` (replace the throwing bodies; keep the modules pure)
- `scripts/benchmark.ts`
- `tests/unit/**` (create this suite)
- Numeric fixtures under `data/testing/` **except** the two shared files above. New files such as
  `data/testing/t01.json` are A's. Do not edit `edge-cases.json` ids or `invalid-ingestion.json`
  except through a contract PR.

**Consumes**

- Types and schemas from `@/lib/contracts`.
- `PersonaSeed` as an argument. Read the type from `@/lib/demo` only inside tests, not inside
  `lib/finance`. The ESLint rule bans that import from the engine. Pass the parsed seed in.
- `FUNDING_RANKING_POLICY`, `LEGAL_WORK_TRANSITIONS` is not A's to enforce. A returns plans. B and E
  enforce permissions.
- Alex and Jordan oracles as test expectations. Do not copy the oracle numbers into the engine as
  constants.

**Exposes**

- `projectDailyBalances`, `optimizeFunding`, `enumerateFundingSources`, `evaluateFeasibility`,
  `estimateCashCost`, `planSpecificLotSale`, `quoteExistingDraw`, `estimatePropertyValue`,
  `explanationFacts`, `buildBaseline`, plus the date and cent helpers in `lib/finance`.
- A may change a finance function's parameters. Inputs and outputs stay contract types. Money stays
  cents. Do not invent a second `Money`.

**Must not**

- Import React, Next, Convex, providers, agents, `lib/demo`, `data/`, or Node I/O.
- Edit `convex/`, `components/`, `app/`, or the demo oracle JSON.
- Mark a plan `executed` or set `executionEnabled`.
- Return a fabricated safe-to-spend when inputs are missing. Return an explicit uncertainty result.
- Treat hypothetical facilities or property equity as cash that can hit a due date.
- Treat the $625 top-up as optional color. It is a minimum that must settle before the buffered rent
  date. A larger top-up is allowed if the business-day calendar requires it. The no-fee totals stay
  $1,519 and $3,709.

**Done when**

- The Alex identities fall out of `optimizeFunding` on the seed, including the early top-up, without
  the function reading `alex.expected.json`.
- Jordan produces the three comparison families and a 25% stress, and the HELOC stays excluded.
- T01–T12 numeric fixtures exist and the assertions in the catalog hold.
- `invalid-ingestion.json` is rejected before it can be projected.
- `pnpm benchmark` writes real metrics and exits 0. It does not invent savings.

## Agent B — Convex

**Owns**

- `convex/**`, including replacing the stubs with real `query` and `mutation` functions once a
  deployment exists.

**Consumes**

- Field meanings in `lib/contracts` and `docs/CONTRACTS.md`.
- `LEGAL_WORK_TRANSITIONS` and `isLegalWorkTransition`. Import them from `../lib/contracts` inside a
  Convex function. Do not copy the graph into a second array.
- The session rules in `convex/sessions.ts` and `docs/ARCHITECTURE.md`.

**Exposes**

- Session create, read, and reset.
- Seed clone into session-scoped rows.
- Workspace read filtered by session.
- Plan store and invalidate.
- Work-item transition, with the audit append in the same mutation.
- Provider-run start and finish. B stores the record. B does not perform the HTTP call.

**Must not**

- Import `lib/finance`. The Next handler computes, then calls a mutation.
- Import React, Next, or `lib/demo` from Convex.
- Add a public unscoped query.
- Store the session secret, an API key, or a raw provider body.
- Deploy, run `npx convex dev` against production, or commit a generated client that embeds a
  deployment URL with a secret. A dev URL in `.env.local` is fine and stays gitignored.
- Accept a persona id from the client as the authorization scope.
- Delete audit rows or plan rows to undo a mistake.

**Schema notes already decided**

- Indexes lead with `sessionId`.
- Contract `id` is stored as `accountId`, `planId`, `workItemId`, and so on, because Convex uses
  `_id`.
- `demoSessions.snapshotVersion` is the current counter. `snapshotVersions` is the history.
- `executionEnabled` on a cloned seed stays false.

**Done when**

- A session cookie's hash round-trips, a second session cannot read the first session's accounts,
  reset restores the canonical seed and bumps the version, and a stale version does not change
  balances.
- Typecheck still passes. If codegen requires a deployment, document the exact command and do not
  fake `_generated`.

## Agent C — UI

**Owns**

- `app/page.tsx`, `app/demo/**`, `app/how-built/**`
- `components/brand/**`, `components/landing/**`, `components/demo/**`, `components/how-built/**`
- `tests/e2e/**` for the visible demo. The skipped scaffold spec can be replaced by real specs. Do
  not point Playwright at a provider and claim it connected.

**Consumes**

- `components/ui` primitives and the tokens in `app/globals.css`.
- `@/lib/demo` fixtures until Agent E's client exists. The placeholder `/demo` page already renders
  the oracles. Replace that with the real panels, and keep the fictional label visible.
- Later, `@/lib/api` types. Do not invent a second response shape.
- Component list and intended props in the feature READMEs under `components/`.

**Exposes**

- The three routes, fully designed, at a 375px width and a 1440px width.
- In-page sections on `/demo`: Autopilot, Capital Studio, Activity, Ask. Not extra routes.
- Honest status text: Scenario-only, Not configured, Unavailable, Simulation only. Never a green
  "connected" without a real call.

**Must not**

- Import `convex`, `lib/finance`, `lib/providers`, `lib/agents`, or `lib/auth`.
- Edit `components/ui` or token names in a feature PR.
- Hard-code $1,519 or $3,709 as if the engine had run, once the engine exists. Display the engine's
  result. Until the API exists, label fixture numbers as fixtures, which the placeholder already
  does.
- Add a login wall in front of `/demo`.
- Show sponsor logos as customer endorsements.

**Done when**

- Both personas are reachable, the stress controls are visible, and a keyboard user can reach them.
  The page still builds with no `.env`.

## Agent D — provider adapters

**Owns**

- `lib/providers/**`
- `lib/agents/**`

**Consumes**

- Interfaces and payloads in `lib/contracts/providers.ts`: `ClaudeAdapter`, `CreaoAdapter`,
  `NessieAdapter`, `CrsAdapter`, `MarketPricesAdapter`, `FhfaAdapter`, plus the timeout constants.
- `.env.example` names. Read values from the environment inside the adapter, not from a committed
  file.

**Exposes**

- `createClaudeAdapter`, `createCreaoAdapter`, `createNessieAdapter`, `createCrsAdapter`,
  `createMarketPricesAdapter`, `createFhfaAdapter`.
- `buildIncidentPacket` for the minimized CREAO payload.
- Health that is `not_configured` when variables are missing, and `connected` only after a live call
  in that process. `liveCallVerified` stays false otherwise.

**Must not**

- Import the finance engine, the fixtures, React, or Convex.
- Add an execution tool to `CLAUDE_READ_ONLY_TOOLS`. That list is a contract.
- Fall back from a failed CREAO v2 call to a guessed v1 URL.
- Retry a Nessie transfer when the response was lost.
- Return a synthetic balance, score, run id, or price labeled as provider data.
- Log a key, a cookie, or a raw financial document.

**Done when**

- Each configured adapter has one real call recorded as a provider run id, and each unconfigured
  adapter stays visibly off. Optional adapters that have no key are cut in `docs/DECISIONS.md`, not
  simulated.

## Agent E — integration

**Owns**

- `app/api/**` (create the route handlers; none exist yet)
- `lib/auth/**`
- `lib/api/**`
- `scripts/reset-demo.ts`, `scripts/evidence-report.ts`
- `tests/integration/**`
- Extensions to `scripts/credentials-check.ts` that still never print values

**Consumes**

- Every schema in `lib/contracts/api.ts` and `lib/contracts/errors.ts`.
- Finance functions from Agent A.
- Convex functions from Agent B, called on the server.
- Adapters from Agent D.
- `issueDemoSession`, `verifyDemoScope`, and `DEMO_COOKIE_NAME`.

**Exposes**

- The routes in the plan: `POST/GET /api/session`, `GET /api/workspace`, `POST /api/scenarios`,
  `POST /api/plan`, `POST /api/actions`, `POST /api/assistant`, `POST/GET /api/recovery`,
  `GET /api/providers/status`. Auth0 routes only if Auth0 is configured, and they must not block
  `/demo`.
- `fetchWorkspace` for the browser. It uses the cookie. It does not talk to Convex.

**Must not**

- Trust a persona id, an actor, or an account id from the body without mapping it through the
  session.
- Honor browser `execute`.
- Put secrets in an error message, a log line, or a client component.
- Import the UI. Route handlers return JSON.
- Make `pnpm test:integration` exit 0 until a real test ran. A skipped provider is not a pass.

**Done when**

- The Alex delay path works through the routes: inject the event, invalidate the old plan,
  recompute, require approval, and refuse a stale version.
- Two sessions cannot read each other.
- Provider status matches reality.

## Order

A, B, and C can start together. A does not need B or C. B does not need A's implementation to define
mutations that store a plan. C can render fixtures before E's routes exist. D needs the contract,
which is already merged, and does not need the UI. E needs A's functions and B's mutations before
the golden path is real, and can stub the HTTP boundary against the schemas before that. E does not
stub a provider success.

If two agents need the same shared file, stop and open a contract PR. Do not both edit
`lib/contracts/funding.ts`.
