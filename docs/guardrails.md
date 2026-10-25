# Portfolio guardrails

This is the design for phases A0 and A1 of `docs/ADDENDUM_GUARDRAILS.md`. A2 (liquidation ranking)
is a separate change and is not implemented here. The addendum file is the owner's text and is not
edited.

Guardrails are session-scoped restrictions on modeled sales. They do not place trades, and they do
not change a balance. Integer cents and `YYYY-MM-DD` dates are unchanged. `executionEnabled` stays
false.

## A0 integration map

Each addendum concept plugs into a module that already existed, except the new policy files.

| Concept                                                     | Where it lives                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `AssetPolicy`, `AssetPolicyDraft`, instrument keys          | `lib/contracts/assetPolicies.ts`                                                    |
| Most-restrictive merge and sale check                       | `lib/finance/assetPolicyRules.ts`                                                   |
| Lot caps before a sale is proposed                          | `lib/finance/positions.ts` (`listSellableLots`)                                     |
| New-collateral exclusion sentences                          | `lib/finance/strategies.ts` (`enumerateFundingSources`)                             |
| Hard failure of a plan that sells a protected lot           | `lib/finance/feasibility.ts`                                                        |
| `avoid_selling` rank penalty after coverage and before cost | `lib/finance/optimizer.ts` (`compareDrafts`)                                        |
| Visible preference note on a modeled sale                   | `lib/finance/schedule.ts`                                                           |
| Empty policies omitted from the forecast hash               | `lib/finance/fingerprint.ts`                                                        |
| Confirmed rows and drafts                                   | `convex/assetPolicies.ts`, `convex/schema.ts`                                       |
| Workspace read and reset                                    | `convex/workspace.ts`, `convex/lifecycle.ts`                                        |
| Memory and HTTP drivers                                     | `app/api/_lib/memoryGateway.ts`, `app/api/_lib/httpGateway.ts`                      |
| Draft, confirm, patch, delete                               | `app/api/policies/`                                                                 |
| Chat draft only                                             | `lib/policies/intent.ts`, `app/api/_lib/assistant.ts`                               |
| Manual editor without Claude                                | `POST /api/policies/drafts`, `lib/policies/resolve.ts`                              |
| Gateway re-check on approve and execute                     | `app/api/_lib/actions.ts`                                                           |
| Plan generation                                             | `app/api/_lib/planning.ts` passes `assetPolicies` into `optimizeFunding`            |
| Capital Studio panel and confirmation card                  | `components/demo/PortfolioGuardrails.tsx`, `components/demo/PolicyConfirmation.tsx` |
| Live market data gate                                       | `lib/providers/marketDataGate.ts`, `.env.example`, `scripts/credentials-check.ts`   |

A2 should call `getEffectiveAssetRestrictions` and take the returned object as `restrictions`. It
should not re-derive precedence. Do not add `lib/finance/liquidation.ts`, `portfolioRisk.ts`,
`marketMetrics.ts`, `app/api/liquidation`, `LiquidationComparison`, `HoldingRiskBadge`, or
`data/testing/portfolio-policy-fixtures.json` in this change.

There is no second optimizer and no second ledger.

## Credential gate

Live Alpaca reads are not part of this change. The placeholders in `.env.example` are:

```text
ALPACA_API_KEY_ID=replace_me
ALPACA_API_SECRET_KEY=replace_me
ALPACA_DATA_BASE_URL=https://data.alpaca.markets
ALPACA_STOCK_FEED=iex
LIQUIDITY_ENABLE_LIVE_MARKET_DATA=false
```

`readMarketDataGate()` reports whether those names are set and never returns the values.
`liveCallsPermitted` is true only when the flag is the string `true` and both key variables are
non-empty. The adapter is read-only (`docs/providers.md`). With the flag left false, scenario marks
stay scenario. `scripts/credentials-check.ts` lists the names as optional and prints `SET` or
`MISSING` only.

`LIQUIDITY_ENABLE_ASSET_POLICIES=false` turns enforcement off. Any other value, including empty, is
on.

## Data model

`AssetPolicy` is one confirmed restriction:

| Field                   | Meaning                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `sessionId`       | Server ids. The browser does not choose `sessionId`.                                                                                        |
| `scope`                 | `all_accounts`, `account`, or `holding`. Account scope requires `accountId`. Holding scope requires `holdingId`. All-accounts forbids both. |
| `instrumentKey`         | `US_EQUITY:NVDA`, `US_BOND:…`, or `CRYPTO:BTC/USD`.                                                                                         |
| `instrumentKind`        | `stock`, `etf`, `bond`, or `crypto`. A key does not match a different kind.                                                                 |
| `rule`                  | `never_sell`, `avoid_selling`, `approval_required`, or `min_units_held`.                                                                    |
| `minUnitsHeld`          | Decimal string. Required only for `min_units_held`, and it must be above zero.                                                              |
| `collateralDisposition` | `exclude` or `separate_approval_required`.                                                                                                  |
| `enabled`, `deletedAt`  | Soft delete sets both `enabled: false` and `deletedAt`.                                                                                     |
| `createdBy`             | Always `user`.                                                                                                                              |
| `version`               | Positive integer. Starts at 1.                                                                                                              |

`AssetPolicyDraft` is not a policy. `status` is `awaiting_confirmation`, `confirmed`, `discarded`,
or `expired`. Drafts expire 24 hours after the server creates them. `exactUserText` is stored for
the audit trail of the proposal and is not logged by the route.

Convex tables are `assetPolicies` and `assetPolicyDrafts`, indexed by session and by policy or draft
id. Reset deletes those rows for the session. The audit log stays.

`CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`.

## Rule precedence

`getEffectiveAssetRestrictions(snapshot, policies)` merges enabled policies onto each holding.

1. `never_sell` blocks every sale leg and sets the sellable quantity to zero. It also excludes the
   holding from new collateral. An already pledged holding is disclosed as still exposed to a
   lender. Existing line capacity is not recomputed.
2. `min_units_held` keeps `unencumbered units − units sold across all legs >= floor`. The higher
   floor wins. `all_accounts` sums the floor across accounts that share the instrument key.
3. `approval_required` may appear on a modeled plan. It is a warning (`POLICY_APPROVAL_REQUIRED`).
   The action gateway still refuses a browser `execute`.
4. `avoid_selling` is a preference. Feasible plans that carry it sort after plans that do not, and
   only after full coverage is decided. The plan stays feasible. The schedule adds risk flag
   `asset_policy_avoided` and a sentence that the preference was not satisfied.

A stronger rule is not weakened by a weaker one. The person has to disable or replace the stronger
rule and confirm that change.

Fail closed, per holding: unverified units (lot sum differs from `holding.units`), a policy whose
instrument kind disagrees with the holding, a duplicate holding id, or a policy that matches
nothing. Those holdings get a null cap and must not be sold. Other holdings keep their own caps, so
a cash plan such as Alex's still runs. `status: "failed_closed"` means at least one instrument could
not be resolved.

`validateSaleLegs(legs, holdings, policies)` sums units per group and returns:

| Result                         | Code                               |
| ------------------------------ | ---------------------------------- |
| Protected or unverified sale   | `POLICY_ASSET_PROTECTED`           |
| Floor would be breached        | `POLICY_MIN_HOLDING`               |
| Key does not match the holding | `POLICY_AMBIGUOUS_ASSET`           |
| Soft avoid                     | warning `POLICY_AVOID_SELLING`     |
| Approval still required        | warning `POLICY_APPROVAL_REQUIRED` |

An empty policy list or an empty leg list returns `{ ok: true, violations: [], warnings: [] }`.

## Enforcement points

1. **Strategy generation.** `listSellableLots` drops or shrinks lots to the cap when policies are
   non-empty. `enumerateFundingSources` adds an exclusion sentence for holdings that cannot be new
   collateral. It does not change `quoteExistingDraw`.
2. **Feasibility.** When policies are non-empty, `evaluateFeasibility` rebuilds legs with
   `saleLegsFromActions` and appends each violation. The plan status becomes `infeasible`. An action
   stores cents. The rebuilt quantity is the smallest tick count whose rounded proceeds equal that
   amount. Extra ticks that do not raise another cent are not a larger sale. If no quantity inside
   the lot explains the cents, the leg is unverified and the plan is infeasible.
3. **Ranking.** `compareDrafts` prefers a plan without `asset_policy_avoided` before it compares
   cost. Both flags absent leaves the previous order, including Ishayu's $1,873.97 securities line.
4. **Action gateway.** `performWorkAction` loads the work item's plan and calls `validateSaleLegs`
   before `approve` or `execute`. A violation calls `recordSaleDenial` (`allowed: false`, no work
   transition, no trade) and throws the policy code. Browser `execute` with no violation is still
   `403 FORBIDDEN`. The work mutation compare-and-swaps `expectedSnapshotVersion`, so a policy
   confirm that bumps the counter makes an older approval `STALE_VERSION`.

`POST /api/plan` passes `snapshot.assetPolicies` only when the feature flag is on. Otherwise it
passes `[]`.

## API

Cookie session on every route. `401` when the cookie is missing. `400` for a bad body. `403` for a
policy denial or a cross-session id. `409 STALE_SNAPSHOT` for a policy write whose counter moved.
`429`, `502`, and `503` are unchanged.

| Route                            | Body                                                                  | Result                                                                                       |
| -------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/policies`              | cookie                                                                | `{ policies, effectiveRestrictions, snapshotVersion, requestId }`                            |
| `POST /api/policies/drafts`      | structured holding or `exactUserText`, plus `expectedSnapshotVersion` | Draft. No policy row.                                                                        |
| `POST /api/policies`             | `{ draftId, expectedSnapshotVersion }`                                | `{ policy, snapshotVersion, invalidatedPlanIds, auditEventId, idempotentReplay, requestId }` |
| `PATCH /api/policies/:policyId`  | `{ updates, expectedSnapshotVersion, confirmRelaxation }`             | Loosening without `confirmRelaxation` is `403 POLICY_CONFIRMATION_REQUIRED`.                 |
| `DELETE /api/policies/:policyId` | `{ expectedSnapshotVersion, confirmRemoval: true }`                   | Soft delete.                                                                                 |
| `POST /api/assistant`            | original body                                                         | Optional `policyDraft`. The answer is not a `FundingPlan`.                                   |

A second confirm of the same draft returns the stored policy, audit id, snapshot version, and
invalidated plan ids with `idempotentReplay: true` and does not write a second audit row.

`GET /api/workspace` includes optional `assetPolicies`. Omitted means an older handler. `[]` means
no saved restriction.

## UI flow

The product still has three routes (`/`, `/demo`, `/how-built`) and two personas (Alex and Jordan).

1. Capital Studio shows **Protected assets** only on the live Jordan model (`capital.guardrails`).
   The fixture fallback omits the field, so the offline screen is unchanged.
2. **Protect** or **Avoid selling** on a holding, or a sentence in Ask or the panel, creates a
   draft.
3. `PolicyConfirmation` shows the draft with **Save restriction** and **Discard**. Discard clears
   the card. It does not delete a saved rule.
4. Save calls `POST /api/policies`, then the engine recomputes. The notice says no trade was placed.
5. **Remove restriction** asks for **Confirm removal** before `DELETE` with `confirmRemoval: true`.
6. An injection or an unknown symbol, including "NVIDIA" when the session has no NVDA holding, shows
   a clarification and does not guess a symbol.

Buttons are text, not color alone. The copy does not say "Assets sold" or "Trade placed". The Alex
presenter is retired. Capital Studio still shows Ishayu's $1,873.97 securities line and the excluded
HELOC. Empty policies do not change those figures.

## How to turn the feature off

Set `LIQUIDITY_ENABLE_ASSET_POLICIES=false` and restart the server. Plan generation receives `[]`.
Policy mutations return `403`. Rows already stored are left in place and apply again when the flag
is not `false`.

## How to remove the feature

1. Set the flag above so behavior matches the pre-guardrail engine while the code is deleted.
2. Delete `lib/contracts/assetPolicies.ts`, `lib/finance/assetPolicyRules.ts`, `lib/policies/`,
   `convex/assetPolicies.ts`, `app/api/policies/`, `components/demo/PortfolioGuardrails.tsx`, and
   `components/demo/PolicyConfirmation.tsx`.
3. Remove the `assetPolicies` and `assetPolicyDrafts` tables, the workspace field, the gateway
   methods, the optional `policyDraft` and `assetPolicies` schema fields, and the calls in
   `positions.ts`, `strategies.ts`, `feasibility.ts`, `optimizer.ts`, `schedule.ts`,
   `fingerprint.ts`, `planning.ts`, `assistant.ts`, and `actions.ts`.
4. Leave `STALE_VERSION` on the older routes. The new error codes can stay in
   `lib/contracts/errors.ts` until a contract change removes them; they are unused when nothing
   throws them.

Do not delete the Jordan or Alex seeds to remove the feature.
