# `lib/providers`

Sponsor adapters. The long note for Agent E is `docs/providers.md`.

## Owns

| Factory                     | Folder          | Notes                                                               |
| --------------------------- | --------------- | ------------------------------------------------------------------- |
| `createNessieAdapter`       | `nessie/`       | Sandbox reads. Transfers are not retried when the response is lost. |
| `createCreaoAdapter`        | `creao/`        | agent.creao.ai app API. Also re-exported from `@/lib/agents`.       |
| `createCrsAdapter`          | `crs/`          | Cut. Throws rather than inventing a score.                          |
| `createMarketPricesAdapter` | `marketPrices/` | Cut. `getPrices` does not invent a quote.                           |
| `createAlpacaMarketAdapter` | `alpaca/`       | Read-only daily bars. The live gate defaults to off.                |
| `createFhfaAdapter`         | `fhfa/`         | Cut. No index series.                                               |
| `createProviderRegistry`    | `registry.ts`   | Builds all of the above, plus Claude.                               |

`types.ts` re-exports the contract payload types. New fields belong in `lib/contracts`.

## Mode

`LIQUIDITY_PROVIDER_MODE=live|fixture`. A missing key selects fixture. Every result carries
`provenance: "live" | "fixture"`.

## Must not import

`lib/finance`, `lib/demo`, React, Next, Convex, UI. Do not label a fixture balance as a Nessie
observation. Live accounts use `origin: "nessie_sandbox"` and `executionEnabled: false`.
