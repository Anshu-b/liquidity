# Deployment runbook

This is a plan. It is not permission to deploy. Do not run `vercel deploy`, `npx convex deploy`, or
a DNS change from the scaffold, and do not run them later until the owner explicitly says to deploy.

The judged demo is the local app: `pnpm dev`. A public URL is optional and comes after the local
golden path works.

## Target

| Layer                  | Service                                             | Role                                           |
| ---------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Web and route handlers | Vercel, Next.js App Router                          | HTTPS, the three pages, server-only API routes |
| Database               | Convex Cloud, a deployment that is not the dev seed | Sessions, plans, work items, audit             |
| Optional login         | Auth0 Regular Web Application                       | Saved workspace. Never required for `/demo`    |
| Models and bank        | Anthropic, CREAO, Nessie, optional CRS              | Server-side only                               |
| Domain                 | The owner's domain, later                           | Convenience. Not required for judging          |

Preview deploys and a `*.vercel.app` host are the fallback if DNS is slow. DNS can take minutes or
many hours. Do not make the custom domain a blocker.

Costs depend on the current free tiers and on how many model and CREAO calls the demo makes. Check
the vendor pages at deploy time. Do not hard-code a quota into the app. This runbook does not start
billing.

## Before anyone deploys

1. The owner says, in writing, that production deployment is approved.
2. `pnpm verify` is green on the commit that will ship.
3. `pnpm dev` loads `/`, `/demo`, and `/how-built` with no secrets.
4. Alex reset and the $1,519 / $3,709 identities work against the real engine, not against the
   scaffold oracle page.
5. `git ls-files` contains no `.env`, no CSV, and no bank export.
6. Any key that showed up in a log or a chat is rotated before it is pasted into Vercel.

## Environment

Set these in the host's secret store. Names match `.env.example`. Values stay empty in git.

No `vercel.json` is required. Vercel detects Next.js, runs `pnpm install`, and builds with
`pnpm build` when the package manager is pnpm. Add a `vercel.json` only if a later change needs a
header, a redirect, or a cron.

### Convex

| Name                     | Where                                                          | Secret |
| ------------------------ | -------------------------------------------------------------- | ------ |
| `NEXT_PUBLIC_CONVEX_URL` | Vercel, all environments that should use that deployment       | No     |
| `CONVEX_DEPLOYMENT`      | Laptop CLI only, for example `dev:happy-animal-123`            | No     |
| `CONVEX_DEPLOY_KEY`      | Vercel secret. Production deploy key from the Convex dashboard | Yes    |

The app uses the real deployment when `NEXT_PUBLIC_CONVEX_URL` is set. It does not silently switch
to the in-memory gateway. One command switches a local process back to memory:

```bash
LIQUIDITY_CONVEX_DRIVER=memory pnpm dev
```

One command uses the deployment named in the environment:

```bash
NEXT_PUBLIC_CONVEX_URL=https://<deployment>.convex.cloud pnpm dev
```

Push functions and build the Next app together, from a shell that already has `CONVEX_DEPLOY_KEY`:

```bash
npx convex deploy --cmd 'pnpm build'
```

That command is the production push. Do not run it until the owner has approved the deploy. A dev
deployment is `npx convex dev`, which prints `NEXT_PUBLIC_CONVEX_URL`. Do not commit that URL.

### Providers

Server-only. Never put a key in a `NEXT_PUBLIC_` variable.

| Name                               | Required for a live call  | Notes                                                                                 |
| ---------------------------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                | Yes, for Claude           | Missing key: fixture explanation, provenance fixture                                  |
| `ANTHROPIC_MODEL`                  | No                        | Override. Empty uses the adapter default                                              |
| `CREAO_API_KEY`                    | Yes, for CREAO            | App-scoped `capi_` trigger key. A `developer.creao.ai` project key is rejected        |
| `CREAO_AGENT_ID`                   | Yes, for CREAO            | No baked-in id. Live base is `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`    |
| `CREAO_API_BASE_URL`               | No                        | Optional origin override. Default origin is `https://agent.creao.ai`                  |
| `NESSIE_API_KEY`                   | Yes, for Nessie           | Query parameter. An empty customer list is not proof of the key                       |
| `NESSIE_BASE_URL`                  | No                        | Default is the Nessie sandbox host                                                    |
| `NESSIE_SEED_IDS_FILE`             | For live reads            | Set to `.nessie-sandbox.json` after `pnpm nessie:seed`. The file is gitignored        |
| `NESSIE_ALEX_*`, `NESSIE_JORDAN_*` | Alternative to the file   | Customer and checking/savings account ids the seed prints                             |
| `DEMO_SESSION_SECRET`              | Production cookie signing | `openssl rand -hex 32`                                                                |
| `LIQUIDITY_PROVIDER_MODE`          | No                        | `fixture` never calls the network. Empty is live only when that provider's key is set |

Without `CREAO_AGENT_ID`, CREAO stays on the fixture path. Without seeded Nessie ids, live Nessie
health is `degraded` with `fallbackReason` `degraded: empty sandbox`, and reads and transfers stay
on the fixture. The demo still computes $1,519 and $3,709. It must not say a transfer posted.

Seed the sandbox once, on a machine that has `NESSIE_API_KEY`, then copy the printed ids into Vercel
(or upload is not required: paste the id variables). Do not commit `.nessie-sandbox.json`.

```bash
pnpm nessie:seed
```

Optional and unused by the judged path: `CRS_BASE_URL`, `CRS_API_KEY`, Auth0 variables,
`APP_BASE_URL`, `MARKET_DATA_API_KEY`. CRS, market prices, and FHFA stay cut.

## Order of operations

1. Create a **new production Convex deployment**. Do not reuse a personal dev deployment that has
   experiments in it. The production seed is the fictional Alex and Jordan data only.
2. Import the Git repository into Vercel. Framework: Next.js. Root: the repo root. Node.js 22.
   Install: `pnpm install`. Do not add a `vercel.json` for this app.
3. In Vercel, set `CONVEX_DEPLOY_KEY` as a secret. Set `NEXT_PUBLIC_CONVEX_URL` as a non-secret. Set
   the provider variables in the table above. Confirm the build log does not echo them.
4. From a trusted shell, with `CONVEX_DEPLOY_KEY` and `NEXT_PUBLIC_CONVEX_URL` exported, push
   functions and build:

   ```bash
   npx convex deploy --cmd 'pnpm build'
   ```

   Vercel's own build can be `pnpm build` after the functions are already on that deployment. If the
   Vercel build itself must push functions, the same `npx convex deploy --cmd 'pnpm build'` is the
   build command, and `CONVEX_DEPLOY_KEY` must be present there. Redeploy after env changes.

5. Open the `*.vercel.app` URL. `/` loads. `/demo` starts an isolated Alex session against the
   deployment, not the memory gateway. Jordan switches. Reset works after refresh. The funding
   identities match the engine. A stale snapshot cannot approve. Provider rows show `fixture` or
   `live` from the adapter. If Nessie has no seeded ids, the row says `degraded: empty sandbox` and
   nothing is marked posted.
6. Auth0, only if it is in scope: add the Vercel host to the callback, logout, and web-origin lists,
   set `APP_BASE_URL`, and prove login and logout. Anonymous `/demo` still works with the cookie
   flags `HttpOnly`, `SameSite=Lax`, and `Secure`.
7. Custom domain, only after the owner has the domain: add it in Vercel, read the records Vercel
   gives for **this** project, and create the apex `A` and `www` `CNAME` at the DNS host. Do not
   reuse an example IP from a blog if the dashboard shows a different value. Keep the `*.vercel.app`
   URL working. Wait for the certificate. Do not change nameservers unless the dashboard requires
   it.
8. Cap how often one anonymous session can call Claude or CREAO. Restrict CORS to the app's origins.
   Check the browser bundle for secrets: search the built client output for `API_KEY`, `sk-`, and
   `DEMO_SESSION_SECRET`.

## After it is up

- `/how-built` matches what really happened. A sponsor that was not called is not listed as
  integrated.
- Mobile width 375px still reaches the demo controls.
- 404 and 500 responses do not include stack traces or keys.
- The README and any public submission get the URL only after this list is true.

## Rollback

Keep the previous Vercel deployment. Point the alias back at it if the new build is bad. Convex
schema changes have to be backward compatible with that previous deployment, or the rollback also
needs a data plan the owner has approved. Do not wipe production data to fix a demo.

## Stop

If any step needs a secret this repo does not have, stop that step, leave the provider as not
configured, and keep the local demo working. Do not invent the missing call.
