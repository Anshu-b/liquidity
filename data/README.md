# `data`

Committed fictional fixtures. No real bank export belongs here or anywhere else in the repo.

## Owns

| Path                             | Role                                            |
| -------------------------------- | ----------------------------------------------- |
| `demo/alex.json`                 | Alex seed. Input. Not the answer.               |
| `demo/alex.expected.json`        | Alex oracle. `$1,519`, `$3,709`, `$625`.        |
| `demo/jordan.json`               | Jordan seed.                                    |
| `demo/jordan.expected.json`      | Jordan structural oracle. `costOracle` is null. |
| `testing/edge-cases.json`        | T01–T12 in words. No balances. Shared.          |
| `testing/invalid-ingestion.json` | Must fail validation. Shared.                   |

Agent A may add `data/testing/t01.json` and similar numeric files. Agent A does not edit the oracle
numbers or the edge-case ids.

## Public interface

JSON, parsed by `lib/demo`. Seeds use `personaSeedSchema`. Oracles use the literal schemas in
`lib/demo/oracles.ts`, so a one-cent drift fails CI.

## Must not

Do not put a CSV, OFX, QFX, QIF, PDF statement, or a file whose name contains `transaction_download`
or `bank-export` in this tree. `.gitignore` is written for those names. Do not label any number
`nessie_sandbox` or `public_market_data`.
