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

Set these in the host's secret store. Names match `.env.example`.

Server-only:

- `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`
- `CREAO_API_KEY`, `CREAO_AGENT_ID`, `CREAO_API_BASE_URL`
- `NESSIE_API_KEY`, `NESSIE_BASE_URL`, and the sandbox account ids if used
- `DEMO_SESSION_SECRET` from `openssl rand -hex 32`
- `CONVEX_DEPLOY_KEY` only if the build must push Convex
- Optional: `CRS_BASE_URL`, `CRS_API_KEY`, the Auth0 variables, `APP_BASE_URL`

Not secret, still not committed with a production value from a laptop:

- `NEXT_PUBLIC_CONVEX_URL`
- `CONVEX_DEPLOYMENT` for the CLI

Never put a key in a `NEXT_PUBLIC_` variable. The client bundle would ship it.

Local values live in `.env.local`, which is gitignored. `.env.example` stays empty.

## Order of operations

1. Create a **new production Convex deployment**. Do not reuse a personal dev deployment that has
   experiments in it. Apply `convex/schema.ts`. The production seed is the fictional Alex and Jordan
   data only.
2. Import the Git repository into Vercel. Framework: Next.js. Root directory: the repo root. Build
   command: `pnpm build` (or the Vercel UI equivalent that runs the same script). Node.js 22.
   Install command: `pnpm install`.
3. Confirm the current Convex-plus-Next build order in the Convex docs for the installed `convex`
   version. Do not assume `next build` deploys functions. If functions must be pushed, do it with
   the production deploy key as a separate, reviewed step.
4. Set the environment variables. Redeploy after they change. Confirm the build log does not echo
   them.
5. Open the `*.vercel.app` URL. `/` loads. `/demo` starts an isolated Alex session. Jordan switches.
   Reset works after refresh. The funding identities match the oracle. A stale snapshot cannot
   approve. Provider status matches the real calls. If Nessie is not connected, the UI says
   simulation only and does not say the transfer posted.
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
