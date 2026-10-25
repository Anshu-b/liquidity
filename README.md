# Liquidity

Liquidity is a Cal Hacks 13.0 prototype. It decides which pool of money should fund an upcoming
obligation, when to move it, and when to leave it alone. The two worked examples are a student
cash-flow demo (Alex Morgan) and a tuition funding comparison (Ishayu; seed id `jordan`). A
deterministic TypeScript engine owns every dollar figure. Language models may explain a result. They
may not calculate the authoritative amount or move money.

The app shell, shared types, design tokens, and demo fixtures are in place. `/`, `/demo`, and
`/how-built` are built. `/demo` runs the golden path on fixtures: it does not forecast through
`lib/finance`, it does not persist a session, and it does not call Claude, CREAO, Nessie, or any
other provider. Nothing here moves real money.

The public demo is <https://liquidity-app.biz>. The worked examples are at
<https://liquidity-app.biz/demo>. `https://www.liquidity-app.biz` redirects to that apex.
<https://liquidity-ten-eosin.vercel.app> is the same Vercel deployment and remains a fallback.

The product specification is [`docs/PLAN.md`](docs/PLAN.md). Decisions that depart from that plan
are in [`docs/DECISIONS.md`](docs/DECISIONS.md). Who may edit which files is in
[`docs/PARALLEL_WORK.md`](docs/PARALLEL_WORK.md).

## What you can run today

`pnpm dev` serves three pages with no credentials and no database:

| Route        | What it is                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `/`          | Product landing page. Fraunces headline. Illustration numbers come from Alex's fixture.                                |
| `/demo`      | Autopilot, Capital Studio, Activity, and Ask. Fixture oracles, a local reducer, honest "not configured" provider rows. |
| `/how-built` | Architecture essay. Every sponsor card says not configured.                                                            |

There is no login. There is no API route yet. The pages do not read `.env`.

## Quickstart

Requirements: Node.js 22 or newer, and pnpm 10.18.1 (the `packageManager` field).

```bash
corepack enable
corepack prepare pnpm@10.18.1 --activate
pnpm install
pnpm dev
```

Open `http://127.0.0.1:3000` or `http://localhost:3000`. You do not need to copy `.env.example` for
this scaffold. Copy it to `.env.local` only when a later phase has a real key to store, and keep
that file untracked.

`next.config.ts` lists `127.0.0.1` in `allowedDevOrigins`. Without that entry, `next dev` treats
127.0.0.1 as a cross-origin host: the HTML arrives, the client never hydrates, and every `/demo`
button is inert. `localhost` hydrates either way. Production ignores the list.

Check the project the same way CI does:

```bash
pnpm verify
```

`pnpm verify` is typecheck, lint, format check, unit tests, and seed validation. It does not call a
provider and it does not launch a browser.

## Scripts

| Script                             | What it does                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm dev`                         | Next.js dev server. No credentials.                                                           |
| `pnpm build`                       | Production build of the three pages. Still no credentials.                                    |
| `pnpm start`                       | Serves the production build. Run `pnpm build` first.                                          |
| `pnpm typecheck`                   | `tsc --noEmit`. Includes `convex/schema.ts`. Does not contact Convex.                         |
| `pnpm lint`                        | ESLint, including the import boundaries in `eslint.config.mjs`.                               |
| `pnpm format`                      | Prettier write. Does not reflow `docs/PLAN.md`.                                               |
| `pnpm format:check`                | Prettier check. Used by CI.                                                                   |
| `pnpm test`                        | Vitest. Contract tests and fixture oracle tests.                                              |
| `pnpm test:watch`                  | Vitest in watch mode.                                                                         |
| `pnpm validate-seeds`              | Parses `data/demo` and re-checks the Alex and Jordan identities.                              |
| `pnpm check:providers`             | Prints `SET` or `MISSING` for every variable in `.env.example`. Never prints a value. Exit 0. |
| `pnpm check:providers -- --strict` | Same report, exit 1 when a sponsor-path variable is missing.                                  |
| `pnpm test:integration`            | Stub. Exit 2. Not a provider pass. Agent E owns the real suite.                               |
| `pnpm test:e2e`                    | Playwright golden path. Not part of `pnpm verify` or CI. See below.                           |
| `pnpm benchmark`                   | Stub. Exit 2. Does not write fake metrics. Agent A owns it.                                   |
| `pnpm reset-demo`                  | Stub. Exit 2. Does not delete anything.                                                       |
| `pnpm evidence-report`             | Stub. Exit 2. No sponsor evidence exists.                                                     |
| `pnpm verify`                      | `typecheck`, `lint`, `format:check`, `test`, and `validate-seeds`.                            |

The plan's `npm run <script>` names are the same scripts. This repo uses pnpm, so `pnpm test`
corresponds to the plan's `npm run test`. See [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Layout

```text
app/                 Next.js routes. Only `/`, `/demo`, `/how-built` exist.
components/ui/       Design primitives (Button, Card, Badge, MoneyAmount, StatusPill).
components/brand/    Wordmark and header shell.
components/landing/  Empty. Agent C's landing sections.
components/demo/     Empty. Agent C's demo panels.
components/how-built/ Empty. Agent C's architecture page sections.
lib/contracts/       Shared types and Zod schemas. The only place those types are defined.
lib/finance/         Pure engine stubs. Agent A implements them.
lib/demo/            Fixture loaders and oracle checks.
lib/auth/            Session stubs. Agent E implements them.
lib/agents/          Claude and CREAO stubs. Agent D implements them.
lib/providers/       Nessie and optional adapter stubs. Agent D implements them.
lib/api/             BFF client stub. Agent E implements it.
convex/              Schema and function stubs. No deployment. Agent B implements them.
data/demo/           Alex and Jordan seeds and expected outputs.
data/testing/        T01–T12 edge-case catalog and one invalid ingestion file.
docs/                Plan, architecture, contracts, ownership, deploy, decisions.
scripts/             Seed check, credential report, and honest stubs.
tests/               Vitest today. Playwright is present and skipped.
```

Each feature folder has a README that says what it owns, what it exports, and what it must not
import.

## Money and fixtures

Money is integer cents. `$1,519.00` is `151900`. Rates are decimals. `9.5%` is `0.095`, never `9.5`.
Scenario dates are `YYYY-MM-DD`. The demo clock is `2026-10-24`.

Alex, on time, needs **$1,519** from savings, including an early **$625** top-up that must settle
before **October 29**. If the October 30 paycheck misses the November 5 card statement, the savings
need is **$3,709**, and the plan stays feasible. Ishayu needs **$40,000** of spring tuition in 60
days and has a fictional securities-backed line at **9.5%**. The engine's chosen modeled cost on
that seed is **$1,873.97** of interest. The seed id stays `jordan`, and `costOracle` stays null.
Those identities are checked by `pnpm test` and `pnpm validate-seeds`.

Personas are fictional. Do not add real bank exports, CSVs, statements, or secrets. `.gitignore`
rejects the usual export extensions.

## What is intentionally absent

- No Convex deployment and no `convex/_generated` directory.
- No route handlers under `app/api`.
- No live or mocked sponsor call. A stub throws rather than returning a fake success.
- No Auth0 requirement. `/demo` must stay anonymous when auth is added later.
- Playwright covers the golden demo path. CI does not install a browser or run it. Use
  `pnpm test:e2e`.

## Presenter shortcuts on `/demo`

Keys do nothing while a field is focused.

| Key       | Action                                                               |
| --------- | -------------------------------------------------------------------- |
| `1`–`4`   | Autopilot, Capital Studio, Activity, Ask                             |
| `A` / `B` | Alex (Scenario A) / Ishayu (Scenario B)                              |
| `D`       | Delay the October 30 paycheck by 8 days                              |
| `E`       | Unexpected expense. The plan needs review. No new total is invented. |
| `T`       | Reject the current transfer                                          |
| `R`       | Reset the fixture                                                    |
| `P`       | Open or close approval                                               |
| `?`       | Shortcut card                                                        |
| `Esc`     | Close overlays                                                       |

`D`, then Review and approve, then `3`, is the golden path. The delayed total is the oracle's
$3,709. Approving records the decision and withholds execution, because Nessie is not configured.
The audit row says `NESSIE_NOT_CONFIGURED`. It does not say the sandbox posted.

## End-to-end test

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

`playwright.config.ts` starts `next dev` on port 3000 and opens `http://127.0.0.1:3000`. That host
only hydrates because of `allowedDevOrigins` above. The spec loads `/demo`, delays payroll, expects
`$3,709.00`, approves, and expects the audit row. CI does not run this command. `pnpm verify` does
not either. A view-model unit test in `tests/demo/view-model.test.ts` does run under `pnpm test`,
and it locks the same oracle figures.

## Further reading

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the pieces fit, and what the scaffold
  actually contains.
- [`docs/CONTRACTS.md`](docs/CONTRACTS.md) — every shared type.
- [`docs/PARALLEL_WORK.md`](docs/PARALLEL_WORK.md) — file ownership for the agents who build on this
  PR.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — live host <https://liquidity-app.biz>. Runbook, not
  permission to deploy.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — where this scaffold chose a simpler reading of the
  plan.
- [`AGENTS.md`](AGENTS.md) — rules for coding agents in this repo.
