# `tests/unit`

Agent A adds engine tests here (`*.test.ts`). Vitest picks them up because `pnpm test` includes
`tests/**/*.test.ts`.

A unit test calls `lib/finance` with a `PersonaSeed` passed as an argument and compares the result
to the oracle. It does not import a provider SDK and it does not read the network.

Do not assert the current throwing stubs. Those tests would fail the moment the engine is real, and
they do not describe a financial result.
