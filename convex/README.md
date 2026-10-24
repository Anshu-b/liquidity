# `convex`

Schema and planned functions. No deployment is configured. `npx convex dev` has not been run. There
is no `convex/_generated` directory, and these files do not import it, so `pnpm typecheck` passes
with an empty environment.

## Owns

| File            | Contents                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `schema.ts`     | `defineSchema` for the tables below. Agent B may add indexes. Renaming a contract field needs a contract PR. |
| `validators.ts` | Convex `v` objects that mirror the contract unions.                                                          |
| `sessions.ts`   | `createDemoSession`, `readDemoSession`, `resetDemoSession`.                                                  |
| `personas.ts`   | `clonePersonaSeed`.                                                                                          |
| `workspace.ts`  | `getWorkspaceSnapshot`.                                                                                      |
| `plans.ts`      | `storeFundingPlan`, `invalidatePlans`.                                                                       |
| `actions.ts`    | `transitionWorkItem`.                                                                                        |
| `audit.ts`      | `appendAuditEvent`, `listAuditEvents`.                                                                       |
| `providers.ts`  | `startProviderRun`, `finishProviderRun`. Storage only, not the HTTP call.                                    |

Tables: `demoSessions`, `personas`, `accounts`, `holdings`, `properties`, `obligations`, `inflows`,
`policies`, `transactions`, `plans`, `workItems`, `auditEvents`, `providerRuns`, `scenarioEvents`,
`snapshotVersions`.

Every row has `sessionId`. Indexes lead with it. The domain `id` is stored as `accountId`, `planId`,
`workItemId`, and the other specific columns because Convex already uses `_id`.
`demoSessions.snapshotVersion` is the current counter. `snapshotVersions` is the history.
`demoSessions.secretHash` is SHA-256 of the cookie secret.

The function files export `PLANNED_*_FUNCTIONS` and `*_RULES` strings. They are not registered
queries. Agent B replaces them with real functions and imports `LEGAL_WORK_TRANSITIONS` from
`../lib/contracts`.

## Public interface

The default schema export, and the planned function names above. There is no client API yet. The
browser must not import this folder.

## Must not import

`lib/finance`, React, Next, `lib/demo`, UI components. Do not store secrets, raw provider bodies, or
bank exports. Do not add an unscoped public query. `auth.config.ts` stays absent until Auth0 is
real.
