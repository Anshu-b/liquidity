# Deployment runbook

The app is deployed on Vercel as a serverless Next.js app. The project environment points at the
Convex **dev** deployment. This file records that setup. It is not permission to deploy again. Do
not run `vercel deploy`, change DNS, or rotate keys unless the owner asks.

## What is live

| Layer                  | Service                                   | Role                                              |
| ---------------------- | ----------------------------------------- | ------------------------------------------------- |
| Web and route handlers | Vercel, Next.js App Router, webpack build | HTTPS, the three pages, server-only API routes    |
| Database               | Convex dev deployment                     | Sessions, plans, work items, audit, recovery rows |
| Models and bank        | Anthropic, CREAO, Nessie, gated Alpaca    | Server-side only                                  |

The public URL is <https://liquidity-app.biz>. `https://www.liquidity-app.biz` redirects to that
apex. <https://liquidity-ten-eosin.vercel.app> is the same Vercel project and stays available so
older links and the extension fallback still resolve. Preview deploys keep their own `*.vercel.app`
hosts.

There is no `npx convex deploy` in this setup. The Convex functions already live on the dev
deployment named by the public URLs below. Vercel does not receive `CONVEX_DEPLOY_KEY`, and a deploy
does not push functions.

## Build

`pnpm build` runs:

```bash
next build --webpack
```

Plain `next build` uses Turbopack on Next.js 16.4.3 and crashes locally and on Vercel with
`NFT module has no content`. Leave `--webpack` on the package script. Vercel installs with
`pnpm install` and builds with `pnpm build`. No `vercel.json` is required.

## Deploy command

From a checkout linked to the Vercel project, on the box:

```bash
vercel deploy --prod
```

The Vercel project's environment must already point at the Convex dev deployment. Do not run
`npx convex deploy` before or as part of this command. Do not add a build command that wraps
`pnpm build` in `npx convex deploy`.

## Environment

Set these on the Vercel project. Names match the list the running deployment uses. Values stay in
the host's secret store and out of git. `.env.example` stays empty of real values.

Server-only keys are never `NEXT_PUBLIC_`.

| Name                                | Notes                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                 | Claude. Missing key: fixture explanation                                           |
| `CREAO_API_KEY`                     | App-scoped `capi_` trigger key. A `developer.creao.ai` project key is rejected     |
| `CREAO_AGENT_ID`                    | Required for a live CREAO call. No baked-in id                                     |
| `NESSIE_API_KEY`                    | Sandbox key, sent as a query parameter                                             |
| `NESSIE_ALEX_CUSTOMER_ID`           | Sandbox customer id for Alex                                                       |
| `NESSIE_ALEX_CHECKING_ACCOUNT_ID`   | Alex checking account id                                                           |
| `NESSIE_ALEX_SAVINGS_ACCOUNT_ID`    | Alex savings account id                                                            |
| `NESSIE_JORDAN_CUSTOMER_ID`         | Sandbox customer id for Jordan                                                     |
| `NESSIE_JORDAN_CHECKING_ACCOUNT_ID` | Jordan checking account id                                                         |
| `NESSIE_JORDAN_SAVINGS_ACCOUNT_ID`  | Jordan savings account id                                                          |
| `ALPACA_API_KEY_ID`                 | Read-only market data. No trading endpoint                                         |
| `ALPACA_API_SECRET_KEY`             | Read-only market data                                                              |
| `NEXT_PUBLIC_CONVEX_URL`            | Dev deployment `*.convex.cloud` URL. Not a secret                                  |
| `NEXT_PUBLIC_CONVEX_SITE_URL`       | Dev deployment `*.convex.site` URL. Not a secret                                   |
| `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` | The string `true` allows Alpaca daily bars. Any other value stays on fixture marks |
| `LIQUIDITY_EXTENSION_ORIGINS`       | Comma-separated `chrome-extension://` origins. Empty denies pairing. Never `*`     |

Optional and unused by the deploy command: `CREAO_API_BASE_URL`, `NESSIE_BASE_URL`,
`ANTHROPIC_MODEL`, `ALPACA_DATA_BASE_URL`, `ALPACA_STOCK_FEED`, `DEMO_SESSION_SECRET`,
`LIQUIDITY_PROVIDER_MODE`. `LIQUIDITY_PROVIDER_MODE=fixture` never calls the network.

Without `CREAO_AGENT_ID`, CREAO stays on the fixture path. Without the Nessie persona ids, live
Nessie health is `degraded` with `fallbackReason` `degraded: empty sandbox`. The demo still computes
$1,519 and $3,709. It must not say a transfer posted.

`NEXT_PUBLIC_CONVEX_URL` selects the deployment. One command uses it locally, still without
`npx convex deploy`:

```bash
NEXT_PUBLIC_CONVEX_URL=https://<deployment>.convex.cloud pnpm dev
```

`LIQUIDITY_CONVEX_DRIVER=memory pnpm dev` forces the in-memory gateway.

`LIQUIDITY_EXTENSION_ORIGINS` stays empty in git. A deployed demo that should accept the unpacked
extension sets it to `chrome-extension://dbiapegagmglnolinhecelcjklpobnkj` (or the id of a packed
build). That value is an origin, not a key. Pairing on the live host also needs the Convex functions
in `convex/extension.ts` pushed to the deployment the site already uses. This repo change does not
run `npx convex deploy`. Until those functions are on the deployment, the pair routes fail instead
of issuing a fake code. Local `LIQUIDITY_CONVEX_DRIVER=memory` exercises the same mutations in
process. See `docs/extension.md`.

## After a deploy

1. Open <https://liquidity-app.biz>. `/` loads. <https://liquidity-app.biz/demo> starts an isolated
   Alex session against the Convex dev deployment, not the memory gateway. `www` redirects to the
   apex. <https://liquidity-ten-eosin.vercel.app> still opens the same deployment.
2. Jordan switches. Reset works after refresh. The funding identities match the engine. A stale
   snapshot cannot approve.
3. Provider rows show `fixture` or `live` from the adapter. If Nessie has no seeded ids, the row
   says `degraded: empty sandbox` and nothing is marked posted.
4. A CREAO recovery started on one lambda can be read on another. The status request uses the stored
   CREAO run id.
5. Confirm the build log used webpack and does not echo secret values.

## Rollback

Keep the previous Vercel deployment. Point the alias back at it if the new build is bad. Do not wipe
the Convex dev deployment to fix a demo. Schema changes have to stay compatible with the deployment
that is still aliased.

## Stop

If a step needs a secret this repo does not have, stop that step, leave the provider as not
configured, and keep the local demo working. Do not invent the missing call. Do not run
`npx convex deploy`.
