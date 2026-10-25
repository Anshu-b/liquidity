# `lib/contracts`

The shared type and Zod module. `docs/CONTRACTS.md` is the long reference. `CONTRACT_SCHEMA_VERSION`
is `2026-10-24.1`.

## Owns

| File              | Contents                                                                       |
| ----------------- | ------------------------------------------------------------------------------ |
| `money.ts`        | `Cents`, `AnnualRate`, `Money`, add, subtract, format.                         |
| `dates.ts`        | `IsoDate`, `DEMO_AS_OF_DATE`.                                                  |
| `enums.ts`        | Closed string unions.                                                          |
| `common.ts`       | Ids, decimal quantities, ratios, `Provenance`.                                 |
| `accounts.ts`     | Accounts, holdings, tax lots, property, credit terms.                          |
| `transactions.ts` | Ledger legs and the transfer-sum rule.                                         |
| `obligations.ts`  | Obligations, inflows, policy.                                                  |
| `funding.ts`      | Actions, plans, forecasts, decisions, hypothetical facilities, ranking policy. |
| `work.ts`         | Work items and `LEGAL_WORK_TRANSITIONS`.                                       |
| `audit.ts`        | Audit events and provider runs.                                                |
| `providers.ts`    | Adapter interfaces, tool names, timeouts.                                      |
| `errors.ts`       | API error envelope.                                                            |
| `extension.ts`    | Purchase drafts, purchase-impact results, and extension pairing payloads.      |
| `api.ts`          | HTTP request and response schemas.                                             |
| `schemas.ts`      | Barrel of every Zod schema.                                                    |
| `index.ts`        | Public barrel.                                                                 |

## Public interface

Import from `@/lib/contracts`. Schemas are also exported from `@/lib/contracts/schemas`.

## Must not import

React, Next, Convex, `lib/finance`, `lib/demo`, `lib/providers`, `lib/agents`, Node `fs`. Zod is the
only external dependency. A change here is a contract pull request.
