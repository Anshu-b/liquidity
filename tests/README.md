# `tests`

## Owns

| Path                        | What runs                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `contracts/*.test.ts`       | Cents, rates, work-item actors, API schemas, secret-looking error messages.                   |
| `fixtures/oracles.test.ts`  | Alex and Jordan identities, T01–T12 ids, invalid ingestion rejected.                          |
| `unit/`                     | Empty. Agent A adds engine tests here.                                                        |
| `integration/`              | Empty. Agent E adds route and Convex tests here. `pnpm test:integration` exits 2 until then.  |
| `e2e/scaffold.skip.spec.ts` | Playwright, skipped. Agent C replaces it with a real walkthrough. CI does not run Playwright. |

`pnpm test` is Vitest and includes only `tests/**/*.test.ts`. It does not include `tests/e2e`.

## Public interface

None. Tests import `@/lib/contracts` and `@/lib/demo`. They do not import `lib/finance` to assert
the oracles, because the engine is not the source of the published identities yet. Agent A's unit
tests will call the engine and compare.

## Must not

Hit the network. Read `.env`. Depend on a Convex deployment. Treat a skip as a provider integration
pass.
