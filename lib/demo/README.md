# `lib/demo`

Fixture loader. Shared with the oracle tests. The finance engine does not import this folder.

## Owns

| Export                                         | Meaning                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `personaSeedSchema`, `PersonaSeed`             | Validated fictional persona.                                     |
| `alexPersona`, `jordanPersona`, `demoPersonas` | Parsed seeds.                                                    |
| `alexOracle`, `jordanOracle`                   | Parsed expected outputs. Literals are locked in the Zod schemas. |
| `edgeCaseCatalog`                              | T01–T12 briefs. No dollar amounts.                               |
| `invalidIngestionFixture`                      | Raw JSON that must fail `personaSeedSchema`.                     |
| `assertAlexOracle`, `assertJordanOracle`       | Re-add the plan's cent identities. Not the optimizer.            |

## Public interface

Import from `@/lib/demo`. Parsing happens at import. A drifted fixture crashes the process, which is
what we want in development and in CI.

## Must not import

`lib/finance`, React, Convex, providers. This folder may import `@/lib/contracts` and the JSON files
under `data/`. Do not add a network fetch to "refresh" a fixture.
