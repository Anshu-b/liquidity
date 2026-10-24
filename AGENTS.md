# Agent rules for Liquidity

Read these before editing code. The long specification is `docs/PLAN.md`. The file-ownership map is
`docs/PARALLEL_WORK.md`. Departures from the plan are `docs/DECISIONS.md`. Shared types are
`docs/CONTRACTS.md`.

## Product rules

- Two fictional personas only in the product UI: Alex and Jordan. T01–T12 never appear in the
  persona switcher.
- Deterministic TypeScript computes money. Claude and CREAO may explain or propose. They may not
  approve, execute, or invent a balance.
- Integer cents. Decimal annual rates (`0.095` = 9.5%). Scenario dates are `YYYY-MM-DD` with no
  local-timezone shift.
- `executionEnabled` stays false until a real provider acknowledgement exists. A simulated ledger
  entry is labeled simulated. A missing credential is "not configured", not a fake "connected".
- Do not move real money, place trades, originate loans, or collect a real SSN.
- Do not commit `.env`, `.env.local`, CSV exports, statements, or provider response bodies.
  `.env.example` stays empty of real values.
- Do not deploy. `docs/DEPLOY.md` is a runbook, not permission.

## Code rules

- Import domain types from `@/lib/contracts`. Do not declare a second `Money`, `FundingPlan`,
  `WorkState`, or provider payload.
- `lib/finance` imports `@/lib/contracts` and local finance files only. The ESLint config rejects
  React, Next, Convex, providers, fixtures, and Node I/O there.
- UI does not import `convex`, `lib/finance`, or `lib/providers`.
- Convex does not import `lib/finance`. The Next handler runs the engine and then calls a mutation.
- Changing a shared type, a demo oracle, a token name, or an ESLint boundary is a contract pull
  request. Feature pull requests do not do it on the side.
- Stubs throw `notImplemented`. Do not replace a throw with a canned balance, a canned plan, or a
  canned provider success.
- New exported functions need a JSDoc that states units, the return value, and failure behavior.

## Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm validate-seeds
```

`pnpm test:integration` runs `tests/integration` against the in-memory gateway. It is not a live
provider pass. `pnpm demo:reset` tells a running `pnpm dev` to discard in-memory sessions.
`pnpm benchmark`, `pnpm reset-demo`, and `pnpm evidence-report` exit 2 on purpose until their owners
implement them. Do not make those exit 0 by printing a fake success.

<!-- prettier-ignore-start -->
<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
<!-- prettier-ignore-end -->
