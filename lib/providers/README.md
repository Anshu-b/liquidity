# `lib/providers`

Bank, credit, price, and index adapters. Agent D implements them. Types are re-exported from
`@/lib/contracts` so this folder does not define a second payload.

## Owns

| Factory                     | Adapter                | Notes                                                              |
| --------------------------- | ---------------------- | ------------------------------------------------------------------ |
| `createNessieAdapter`       | Accounts and transfers | Sandbox only. 6s timeout. No blind retry. `unknown` is not posted. |
| `createCrsAdapter`          | Authorized test report | Optional. No real SSN. No invented score.                          |
| `createMarketPricesAdapter` | Quotes                 | Optional. Scenario marks do not go through here.                   |
| `createFhfaAdapter`         | Index series           | Optional. No series file is in the repo.                           |

`types.ts` re-exports `NessieAdapter`, `CrsAdapter`, `MarketPricesAdapter`, `FhfaAdapter`,
`ProviderAdapter`, `ProviderHealth`, and the payload types.

## Public interface

The factories. Each returns the interface from the contract. Today they throw.

## Must not import

`lib/finance`, `lib/demo`, React, Next, Convex, UI. Do not label a fixture number as a Nessie
balance inside this folder.
