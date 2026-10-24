# `app/api`

No route handlers are registered. A handler that returned 501 would still be a live URL. Agent E
creates the files when the engine and Convex mutations exist.

## Owns

Agent E will add:

| File                                                                    | Methods       | Contract                                                  |
| ----------------------------------------------------------------------- | ------------- | --------------------------------------------------------- |
| `session/route.ts`                                                      | `POST`, `GET` | `createSessionRequestSchema`, `readSessionResponseSchema` |
| `workspace/route.ts`                                                    | `GET`         | `workspaceSnapshotSchema`                                 |
| `scenarios/route.ts`                                                    | `POST`        | `injectScenarioRequestSchema`                             |
| `plan/route.ts`                                                         | `POST`        | `createPlanRequestSchema`                                 |
| `actions/route.ts`                                                      | `POST`        | `workActionRequestSchema`                                 |
| `assistant/route.ts`                                                    | `POST`        | `assistantRequestSchema`                                  |
| `recovery/route.ts`                                                     | `POST`, `GET` | `startRecoveryRequestSchema`, `recoveryStatusQuerySchema` |
| `providers/status/route.ts`                                             | `GET`         | `providerStatusResponseSchema`                            |
| `auth/login/route.ts`, `auth/callback/route.ts`, `auth/logout/route.ts` | optional      | Only if Auth0 is configured. Must not block `/demo`.      |

## Public interface

JSON bodies from `@/lib/contracts`. Errors from `apiErrorBody`. The session cookie is
`liquidity_demo`, HttpOnly. The actor is never a body field. Browser `execute` is 403.

## Must not import

Client components. Route handlers may import `@/lib/contracts`, `@/lib/finance`, `@/lib/auth`,
Convex server functions, and provider factories. They must not import `@/lib/demo` to answer a live
session. Seeds are cloned through Convex. They must not log secrets or raw provider payloads.
