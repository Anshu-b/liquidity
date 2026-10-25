# Contracts

`@/lib/contracts` is the only module that defines shared types. Zod schemas live next to the types.
`lib/contracts/schemas.ts` re-exports every schema for the path the plan names. Feature code imports
from `@/lib/contracts` or from `@/lib/contracts/schemas`. It does not declare a parallel interface.

`CONTRACT_SCHEMA_VERSION` is `2026-10-24.1`. Fixtures and stored plans carry it. Bump it only in a
contract pull request.

Validators run at the edges: fixture load, HTTP handlers, and any Convex write that accepts JSON.
The finance engine may trust a value that has already been parsed, and it still must not widen cents
back into a float.

## Money

| Type         | Meaning                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `Cents`      | Branded safe integer. `$1,519.00` is `151900`. Negative is allowed on ledger legs and shortfalls. |
| `AnnualRate` | Decimal annual rate in `0..1`. `0.095` is 9.5%. `9.5` throws.                                     |
| `Money`      | `{ amountCents, currency: "USD" }`. There is no second dollar field.                              |

Helpers: `cents`, `annualRate`, `money`, `addCents`, `subtractCents`, `formatUsd`. `formatUsd`
splits the integer into dollars and a two-digit remainder. Schemas: `centsSchema`,
`annualRateSchema`, `moneySchema`.

Proportional allocation and `principal * rate * days / 365` are not here. Those throw from
`lib/finance/money.ts` until Agent A implements them.

## Dates

| Type              | Meaning                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| `IsoDate`         | Branded `YYYY-MM-DD` that exists on the calendar. Checked with UTC fields so the host timezone cannot move the day. |
| `DEMO_AS_OF_DATE` | `2026-10-24`. Every seeded demo uses this instead of the wall clock.                                                |

`isoDateTimeSchema` is an ISO-8601 instant with an offset (`Z` or `±hh:mm`). Use it for
`observedAt`, `createdAt`, and audit timestamps. Do not use it for a due date.

## Discriminants

Closed string sets in `lib/contracts/enums.ts`. Adding a member is a contract change.

| Name                       | Members                                                                                                                                                   | Use                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `DataOrigin`               | `scenario`, `manual_demo`, `nessie_sandbox`, `crs_test`, `public_market_data`, `fhfa_index`                                                               | Where a figure came from. Fixtures use `scenario`.                                                                       |
| `Verification`             | `confirmed`, `expected`, `estimated`, `stale`, `unavailable`                                                                                              | How hard the UI may lean on it.                                                                                          |
| `AssetKind`                | `checking`, `savings`, `brokerage`, `stock`, `etf`, `bond`, `crypto`, `property`                                                                          | Instruments.                                                                                                             |
| `AccountKind`              | `AssetKind` plus `credit_card`, `line_of_credit`, `mortgage`                                                                                              | Account rows. A card is not an asset.                                                                                    |
| `HoldingKind`              | `stock`, `etf`, `bond`, `crypto`                                                                                                                          | Positions. Cash has no holdings.                                                                                         |
| `FundingKind`              | `checking_cash`, `savings_transfer`, `sell_security`, `sell_crypto`, `existing_credit_line`, `existing_heloc`, `hypothetical_heloc`, `hypothetical_sbloc` | How a plan raises money. Hypothetical kinds cannot satisfy a due date. Jordan's approved line is `existing_credit_line`. |
| `ObligationKind`           | `rent`, `credit_card_statement`, `utility`, `purchase`, `invoice`                                                                                         | Why cash must leave.                                                                                                     |
| `ObligationStatus`         | `upcoming`, `projected`, `paid`                                                                                                                           | Bill lifecycle.                                                                                                          |
| `Actor`                    | `system`, `user`, `claude`, `creao`, `gateway`, `provider`                                                                                                | Who caused an event. The client does not choose this.                                                                    |
| `WorkState`                | `NEW`, `PROPOSED`, `NEEDS_INFO`, `APPROVED`, `EXECUTING`, `POSTED`, `REJECTED`, `FAILED`, `CANCELLED`                                                     | Work-item lifecycle.                                                                                                     |
| `WorkCommand`              | `propose`, `request_details`, `answer`, `approve`, `reject`, `execute`, `cancel`, `sandbox_provider_confirmed`, `error`, `replan`                         | Edges. Legal triples are separate.                                                                                       |
| `CreditFacility`           | `credit_card`, `sbloc`, `heloc`, `other`                                                                                                                  | Product behind a liability account.                                                                                      |
| `ValuationMethod`          | `manual`, `fhfa_ratio`, `scenario_assumption`                                                                                                             | How a property value was made. `fhfa_ratio` needs sourced index points.                                                  |
| `PlanStatus`               | `conditional`, `ready`, `infeasible`, `needs_approval`, `executed`                                                                                        | `conditional` still depends on an unconfirmed inflow.                                                                    |
| `TransactionKind`          | `transfer`, `card_payment`, `income`, `expense`, `adjustment`                                                                                             | Ledger kind. See sign rules below.                                                                                       |
| `BaselineId`               | `checking_only`, `checking_then_savings`, `fixed_due_date`                                                                                                | Naive strategies the benchmark compares.                                                                                 |
| `ProviderName`             | `claude`, `creao`, `nessie`, `crs`, `market`, `fhfa`, `auth0`                                                                                             | Adapter id.                                                                                                              |
| `ProviderConnectionStatus` | `connected`, `not_configured`, `degraded`, `failed`                                                                                                       | UI health. Scaffold default is `not_configured`.                                                                         |
| `ProviderRunStatus`        | `pending`, `completed`, `failed`, `timed_out`                                                                                                             | One outbound attempt.                                                                                                    |
| `ScenarioEventName`        | `payroll_delayed`, `emergency_expense`, `reject_transfer`, `market_drop_25pct`                                                                            | Demo injections.                                                                                                         |
| `DemoPersonaId`            | `alex`, `jordan`                                                                                                                                          | The only ids `POST /api/session` accepts. `T01` fails validation.                                                        |
| `HorizonDays`              | `60`, `180`                                                                                                                                               | Autopilot versus the loan comparison.                                                                                    |
| `PublicActionName`         | `approve`, `reject`, `execute`, `cancel`                                                                                                                  | Browser action names. `execute` is accepted so the handler can return 403.                                               |

`UnitRatio` is a plain number in `0..1` that is not an interest rate. Loan-to-value and the 25%
market drop use it. `0.25` means 25%.

## Provenance

`Provenance` is `{ origin, observedAt, verification, providerReference? }`. Every account, holding,
property, and transaction has one. `providerReference` is the provider's own id for a real
observation. It is never an API key. A fixture must not set `origin` to `nessie_sandbox` or
`public_market_data`.

## Identifiers and quantities

`idSchema` is 1–81 characters, starting with a letter or digit, then letters, digits, `_`, or `-`.
Fixture ids are semantic (`alex-checking`). Convex `_id` is a different value.
`decimalQuantitySchema` is a non-negative decimal string (`100`, `0.20000000`). Crypto units are
never binary floats.

## Accounts, holdings, property

### `FinancialAccount`

Required: `id`, `personaId`, `kind`, `name`, `observation`, `includedInForecast`, `fundingEligible`,
`executionEnabled`.

Optional balances, all cents: `balanceCents` (cash), `marketValueCents`, `creditLimitCents`,
`availableCreditCents`, `outstandingBalanceCents`, `statementBalanceCents`, `currentBalanceCents`,
`minimumDueCents`.

Optional terms: `apr`, `apy` (both `AnnualRate`), `dueDate`, `statementCloseDate`,
`gracePeriodAssumed`, `institution`, `providerAccountId`, `creditFacility`, `creditTerms`.

`fundingEligible` means the optimizer may draw the account. `executionEnabled` means a live provider
may move money. Seeded accounts set `executionEnabled` to false. `includedInForecast` means the
projector knows about the account. Alex's brokerage is included and not eligible.

A card uses `currentBalanceCents` for everything owed and `statementBalanceCents` for the statement.
Those differ on purpose ($3,400 versus $3,000 for Alex). The obligation amount for the card is the
statement balance.

### `CreditTerms`

`rateVariability` is `fixed` or `variable`. `maxLtv` is a covenant ratio. `collateralAccountIds`
names accounts whose sale must reduce borrowing capacity. The same units cannot be sold and still
support an undiminished line.

### `TaxLot`

`id`, `acquiredOn`, `quantity`, `remainingCostBasisCents`, `eligibleForSpecificIdentification`.
Basis is not the tax owed.

### `Holding`

`id`, `accountId`, `assetKind`, `symbol`, `units`, `unitPriceCents`, `estimatedMarketValueCents`,
`lots`, `collateralPledged`, `observation`. The market value is a committed integer. Callers do not
recompute it with a binary float at the boundary. A fixture symbol is not a live quote.
`collateralPledged` means the position is already encumbered.

### `Property`

`id`, `locationRegion`, `boughtOn`, `purchasePriceCents`, `outstandingMortgageCents`, optional index
fields (`hpiOriginal`, `hpiLatest`, `indexSeriesId`), optional `estimateDate` and
`estimatedValueCents`, `valuationMethod`, `observation`. Equity is
`estimatedValueCents - outstandingMortgageCents`. It is not spendable cash. Jordan uses
`scenario_assumption` and has no index fields.

## Transactions

### Sign convention

- Asset account: positive `amountCents` increases the asset.
- Liability account: positive `amountCents` increases the amount owed.
- A transfer has two or more legs that sum to zero.
- A card payment is a negative checking leg and a negative card leg. It is not an expense. The
  purchase that created the debt is the consumption.

### `LedgerLeg`

`id`, `accountId`, `amountCents`, `memo`.

### `Transaction`

`id`, `personaId`, `bookedOn`, optional `postedOn`, `eventPriority`, `description`, `kind`, `legs`,
`observation`. Same-day order is `eventPriority` ascending, then `id` ascending. Opening balances
live on the accounts. An empty `transactions` array does not mean the balances are zero. The Alex
and Jordan seeds are empty on purpose.

## Obligations, inflows, policy

### `Obligation`

`id`, `type`, `title`, `amountCents`, `dueDate`, `status`, `verified`, optional
`minimumPaymentCents`, optional `accountId`. For a card statement, `amountCents` is the statement
balance. The minimum is not a full payoff.

### `Inflow`

`id`, `title`, `amountCents`, `expectedOn`, optional `receivedOn`, `verified`. Alex's paychecks are
`verified: false`. The protected lane ignores them.

### `Policy`

`checkingFloorCents`, `savingsFloorCents`, `requireApprovalForEveryTransfer`, `allowSales`,
`allowBorrowing`, `protectRetirementAccounts`, `paymentBufferDays`, `notifyThresholdCents`. Floors
are minimum balances that must remain. `allowBorrowing` allows already-approved facilities only.
`paymentBufferDays` is in business days. Both seeds use 2. `notifyThresholdCents` is 0 in the seeds
because the plan named the field and did not give a threshold.

## Funding

### `FUNDING_RANKING_POLICY`

In order: full coverage, no policy violations, lowest modeled cash cost in cents, lowest risk
category, fewest actions, stable lexical candidate id. This is the best enumerated candidate, not a
claim of global optimality. The engine should cap enumeration at 25 candidates.

### `FundingAction`

`id`, `kind`, `sourceId`, optional `destinationId`, `amountCents` (positive; the kind says what
happens), `effectiveOn`, `expectedSettlementOn`, `approvalRequired`, optional `facilityId`,
`scenarioOnly`. Hypothetical and simulated actions set `scenarioOnly`. They are not sent to a
provider.

### `FundingPlan`

`id`, `personaId`, `version`, `asOfDate`, `obligationIds`, `actions`, `status`, `estimatedCostCents`
(cents or null when infeasible), `costBreakdown` (string keys to cents), `riskFlags`,
`explanationFacts`, `assumptionIds`, `forecastHash`, `createdAt`, `contractSchemaVersion`.
`explanationFacts` are deterministic strings. They are not model prose. `forecastHash` identifies
the snapshot. A later event that changes it invalidates the plan.

### `ExcludedInstrument`

`id`, `reason`. Hypothetical facilities and ineligible brokerage accounts belong here when the
optimizer refuses them.

### `DailyForecast`

`date`, `checkingClosingCents`, `savingsClosingCents`, `protectedClosingCents`,
`conditionalClosingCents`, `events`, `policyBreaches`. The two lane fields are authoritative. A
non-empty `policyBreaches` means that day cannot be executed. A breach is reported on the day it
happens, not hidden in an ending balance.

### `FundingDecision`

`plan`, `candidates`, `forecast`, `excludedInstruments`, `rankingPolicy`. `plan` is present even
when `status` is `infeasible`. The object then explains the shortfall.

### `HypotheticalFacility`

`id`, `kind` (`hypothetical_heloc` or `hypothetical_sbloc`), `title`, `disclosure`,
`eligibleForDueDateFeasibility: false`, `scenarioOnly: true`. The literals are part of the type. Do
not widen them. Jordan's disclosure is "Not an existing facility—requires application".

## Work items

### `WorkTransition` and `LEGAL_WORK_TRANSITIONS`

Each edge is `{ from, command, actor, to }`. `isLegalWorkTransition` and `nextWorkState` are the
spec. Convex must use them, not a rewritten copy. The actor argument is the trusted role. A
client-supplied actor is ignored.

Legal edges:

| From         | Command                      | Actor                   | To           |
| ------------ | ---------------------------- | ----------------------- | ------------ |
| `NEW`        | `propose`                    | `system` or `creao`     | `PROPOSED`   |
| `PROPOSED`   | `request_details`            | `system` or `creao`     | `NEEDS_INFO` |
| `NEEDS_INFO` | `answer`                     | `user`                  | `PROPOSED`   |
| `PROPOSED`   | `approve`                    | `user`                  | `APPROVED`   |
| `APPROVED`   | `execute`                    | `gateway`               | `EXECUTING`  |
| `EXECUTING`  | `sandbox_provider_confirmed` | `gateway` or `provider` | `POSTED`     |
| `EXECUTING`  | `error`                      | `gateway` or `provider` | `FAILED`     |
| `FAILED`     | `replan`                     | `system`                | `PROPOSED`   |
| `PROPOSED`   | `reject`                     | `user`                  | `REJECTED`   |
| `REJECTED`   | `replan`                     | `system`                | `PROPOSED`   |
| `PROPOSED`   | `cancel`                     | `user`                  | `CANCELLED`  |

Claude is not an actor on any edge. `replan` stores a new plan version. It does not edit the failed
history. `CANCELLED` has no exit.

### `WorkItem`

`id`, `sessionId`, `personaId`, optional `planId`, `obligationIds`, `state`, `snapshotVersion`,
optional `idempotencyKey`, `title`, `createdAt`, `updatedAt`. A repeated idempotency key returns the
original result and does not post twice. A mismatched `snapshotVersion` is a stale write.

## Audit and provider runs

### `AuditEvent`

`id`, `sessionId`, `timestamp`, `actor`, `eventType`, optional `workItemId`, `allowed`,
`reasonCode`, optional `beforeHash` and `afterHash`, optional `delta`, `evidenceRefs`, optional
`providerRunId`. `reasonCode` is a stable token. `delta` must not contain secrets or raw provider
bodies. Denied actions still append a row when that write is safe. Rows are not deleted.

### `ProviderRun`

`id`, `sessionId`, `provider`, `operation`, `requestId`, `status`, `startedAt`, optional
`finishedAt`, optional `externalReference`, optional `errorCode`. `sessionId` is required so a run
cannot be read across demos. `completed` is legal only after a real response. Fixtures do not insert
`completed`.

## Provider adapters

Interfaces, not implementations. Factories in `lib/agents` and `lib/providers` throw.

| Interface             | Operations                               | Limits                                                                                                                                                   |
| --------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProviderAdapter`     | `healthCheck`, `getCapabilities`         | `liveCallVerified` only after a live call. A configured key may report `connected` before that call. Provenance stays `fixture` until the call succeeds. |
| `ClaudeAdapter`       | `explain`                                | Tools: `CLAUDE_READ_ONLY_TOOLS`. Max 8 calls. 12s foreground timeout. No execution tool.                                                                 |
| `CreaoAdapter`        | `startRecovery`, `getRecovery`           | Poll interval 4.5s. 429 backoff cap 20s. Background budget 45s. UI must not freeze. Result is ignored if `snapshotVersion` moved.                        |
| `NessieAdapter`       | `listAccounts`, `getAccount`, `transfer` | 6s per attempt. No blind retry. `unknown` is not "posted".                                                                                               |
| `CrsAdapter`          | `readAuthorizedTestReport`               | Test identity key only. Absent fields stay absent.                                                                                                       |
| `MarketPricesAdapter` | `getPrices`                              | `public_market_data` only with a real `observedAt`.                                                                                                      |
| `FhfaAdapter`         | `getSeries`                              | No series file is shipped.                                                                                                                               |

`CreaoIncidentPacket` is the minimized body: work item id, snapshot version, before and after
summaries, infeasibility reasons, approved candidate ids, allowed actions. No bank identifiers.

`getRecovery(recoveryRunId, externalReference?)` polls `GET /runs/{externalReference}` when the
caller stored CREAO's run id. It does not request `/runs/creao-<localId>`. A missing external id
with no cached run does not invent one.

`NessieTransferRequest` requires `idempotencyKey`. `NessieTransferResult.status` is `posted`,
`pending`, `unknown`, or `failed`.

`ProviderHealth.liveCallVerified` is false in every fixture.

Adapter results include `provenance: "live" | "fixture"` (`responseProvenanceSchema`). That string
is not the financial `Provenance` object. It is required on `ClaudeExplainResult`, `CreaoRunHandle`,
`NessieAccountSnapshot`, and `NessieTransferResult`. Optional `fallbackReason` explains a fixture
substitution and must not contain a secret. A CREAO handle with `providerStatus: "completed"` and
`provenance: "fixture"` is not a sponsor completion. HTTP assistant, recovery, and provider-status
bodies may carry the same fields; they are optional so an unwired handler still validates. Agent E
should copy them through so the UI can tell a fixture from a sponsor call.

## Errors

`ApiErrorBody` is `{ error: { code, message, retryable }, requestId }`.

| Code                             | HTTP | Retryable |
| -------------------------------- | ---- | --------- |
| `INVALID_INPUT`                  | 400  | no        |
| `POLICY_AMBIGUOUS_ASSET`         | 400  | no        |
| `LIQUIDATION_INSUFFICIENT_FUNDS` | 400  | no        |
| `UNAUTHENTICATED`                | 401  | no        |
| `FORBIDDEN`                      | 403  | no        |
| `POLICY_ASSET_PROTECTED`         | 403  | no        |
| `POLICY_MIN_HOLDING`             | 403  | no        |
| `POLICY_CONFIRMATION_REQUIRED`   | 403  | no        |
| `STALE_VERSION`                  | 409  | yes       |
| `STALE_SNAPSHOT`                 | 409  | yes       |
| `MARKET_DATA_STALE`              | 409  | yes       |
| `RATE_LIMITED`                   | 429  | yes       |
| `PROVIDER_FAILED`                | 502  | yes       |
| `PROVIDER_UNAVAILABLE`           | 503  | yes       |
| `MARKET_DATA_UNAVAILABLE`        | 503  | yes       |
| `NOT_IMPLEMENTED`                | 501  | no        |

`apiErrorBody` sets `retryable` from the code and throws if the message or the request id looks like
a secret (`api_key`, `bearer`, `sk-ant-`, a private-key banner, `CONVEX_DEPLOY`). That check is a
backstop. Callers still write safe messages.

## HTTP payloads

Every success body includes `requestId`. Mutating bodies include `expectedSnapshotVersion` except
session create. The handler compares it to the session counter inside the same server transaction.

| Schema                         | Route                       | Required fields                                                                                                                                                                                                                                                       |
| ------------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSessionRequestSchema`   | `POST /api/session`         | `personaId` (`alex` or `jordan`), optional `reset`                                                                                                                                                                                                                    |
| `createSessionResponseSchema`  |                             | `sessionId`, `personaId`, `snapshotVersion`, `requestId`. The secret is the cookie, not the body.                                                                                                                                                                     |
| `readSessionResponseSchema`    | `GET /api/session`          | `sessionId`, `personaId`, `expiresAt`, `requestId`                                                                                                                                                                                                                    |
| `workspaceSnapshotSchema`      | `GET /api/workspace`        | Persona, accounts, holdings, properties, obligations, inflows, policy, transactions, hypothetical facilities, forecast, `currentPlan` or null, work items, audit events, `snapshotVersion`, provider statuses, `requestId`                                            |
| `injectScenarioRequestSchema`  | `POST /api/scenarios`       | `event`, `expectedSnapshotVersion`                                                                                                                                                                                                                                    |
| `injectScenarioResponseSchema` |                             | `snapshotVersion`, `insertedEventId`, `invalidatedPlanIds`, `requestId`                                                                                                                                                                                               |
| `createPlanRequestSchema`      | `POST /api/plan`            | `obligationIds`, `horizonDays`, `expectedSnapshotVersion`, optional `override`                                                                                                                                                                                        |
| `createPlanResponseSchema`     |                             | `snapshotVersion`, `plan`, `candidates`, `forecast`, `excludedInstruments`, `requestId`                                                                                                                                                                               |
| `workActionRequestSchema`      | `POST /api/actions`         | `workItemId`, `action`, `expectedSnapshotVersion`, `idempotencyKey`, optional `reason`                                                                                                                                                                                |
| `workActionResponseSchema`     |                             | `workItemId`, `state`, `auditEventId`, optional `providerRunId`, `requestId`                                                                                                                                                                                          |
| `assistantRequestSchema`       | `POST /api/assistant`       | `message`, optional `planId`, `expectedSnapshotVersion`                                                                                                                                                                                                               |
| `assistantResponseSchema`      |                             | `answer`, `evidenceRefs`, `modelStatus`, `requestId`, optional `policyDraft`                                                                                                                                                                                          |
| `startRecoveryRequestSchema`   | `POST /api/recovery`        | `workItemId`, `expectedSnapshotVersion`                                                                                                                                                                                                                               |
| `startRecoveryResponseSchema`  |                             | `recoveryRunId`, `providerStatus` (`pending` or `failed`), `requestId`                                                                                                                                                                                                |
| `recoveryStatusQuerySchema`    | `GET /api/recovery`         | `recoveryRunId`                                                                                                                                                                                                                                                       |
| `recoveryStatusResponseSchema` |                             | `recoveryRunId`, `status`, optional `analysis`, optional `failureCause`, `comparison`, `proposal`, `evidence`, `nextQuestion`, `proposedCandidateId`, `recommendedCandidateId`, `recommendationSource` (`engine` or `creao`), `warnings`, `evidenceRefs`, `requestId` |
| `providerStatusResponseSchema` | `GET /api/providers/status` | `providers[]` of `{ name, status, purpose, lastVerifiedAt? }`, `requestId`                                                                                                                                                                                            |

`PlanOverride` may set `purchaseAmountCents`, `purchaseDueOn`, `repaymentMonths`,
`checkingFloorCents`, `savingsFloorCents` for one calculation. It does not silently rewrite the
stored policy.

`PersonaSummary` includes `fictional: true`. The UI keeps that label visible.

No route is mounted in the scaffold. The schemas are the wire contract so the handlers and the
client cannot drift when Agent E adds them.

## Demo oracles, which are not domain types

`lib/demo` validates two extra documents. They are the published answers for the seeds, not types
the engine returns.

Alex (`data/demo/alex.expected.json`): obligations `$4,509` (`450900` cents), checking after the
on-time paycheck `$3,990`, net savings `$1,519`, early top-up `$625` before `2026-10-29`, remainder
`$894`, delayed net savings `$3,709`, horizon checking `$1,000`, horizon savings `$2,291`, max
savings draw `$4,000`, delayed paycheck shown at `2026-11-07`.

Ishayu, stored as persona id `jordan` (`data/demo/jordan.expected.json`): need `$40,000` due
`2026-12-23`, horizon 60, repayment 6 months, protected cash above reserves `$0`, securities
`$145,000` in two lots, crypto `$18,000`, property equity `$400,000`, SBLOC limit and available
`$60,000` at `0.095` with max LTV `0.5`, HELOC ineligible, `costOracle: null`. The display name is
Ishayu. `?studio=ishayu` and `?persona=ishayu` open the studio. `jordan` query values are aliases.

`assertAlexOracle` and `assertJordanOracle` re-add those figures from the seeds. They are not the
optimizer.

## Asset policies

`AssetPolicy` and `AssetPolicyDraft` live in `lib/contracts/assetPolicies.ts`.
`CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1` because `FundingPlan` did not change.
`workspaceSnapshotSchema.assetPolicies` and `assistantResponseSchema.policyDraft` are optional.

Rules are `never_sell`, `avoid_selling`, `approval_required`, and `min_units_held`. Scopes are
`all_accounts`, `account`, and `holding`. `instrumentKey` is `US_EQUITY:NVDA`, `US_BOND:…`, or
`CRYPTO:BTC/USD`. `createdBy` is the literal `user`. `minUnitsHeld` is a decimal string and is
required only for `min_units_held`.

`POST /api/policies` accepts only `{ draftId, expectedSnapshotVersion }`. Drafts are
`POST /api/policies/drafts`. A stale policy confirm, patch, or delete is `409 STALE_SNAPSHOT`.
Existing plan and action routes keep `STALE_VERSION`.

The pure restriction object is `EffectiveAssetRestrictions` from `getEffectiveAssetRestrictions`. A2
consumes that object and does not re-derive precedence.

## Purchase drafts and extension pairing

`PurchaseDraft` and `PurchaseImpactResult` live in `lib/contracts/extension.ts`.
`CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1` because `FundingPlan` did not change.

`amountCents` is a positive integer of at most `25000000` cents (`$250,000.00`). `currency` is the
literal `USD`. A different currency does not validate and is not converted. `siteOrigin` must equal
a URL origin: `https` anywhere, `http` only for `localhost` and `127.0.0.1`. Paths, queries, and
fragments fail. Merchant and title text reject markup and runs of 13 or more digits.

`amountKind` is `item_price`, `subtotal`, `estimated_total`, `final_total`, or `user_entered`.
`extractionMethod` is `json_ld`, `semantic_dom`, `user_selected`, or `manual`. `confidence` is
`high`, `medium`, or `needs_confirmation`. `taxAndShippingIncluded` is `true`, `false`, or
`"unknown"`. `intendedPurchaseOn` is a scenario date.

`POST /api/purchase-impact` accepts `{ purchase, paymentMethod? }` where `paymentMethod` is
`checking` or `credit_card`. The success body is `PurchaseImpactResult`: affordability (`covered`,
`tradeoffs`, `not_safely_funded`, `insufficient_data`), assumption rows, immediate cent deltas,
payment timing, existing obligations, `incrementalFundingNeededCents` or null, optional
`firstPotentialShortfallOn`, canonical `dailyForecast` arrays, up to eight candidate summaries,
reason strings, and `safeToSpend`. The route fills that body with `evaluateScenarioImpact` and
`toPurchaseImpactResult`. It does not invent a provider balance and it does not write.

`safeToSpend` is `{ beforeCents, afterCents }`. Both are integer cents or null. Null means verified
checking data was missing. `beforeCents` is `assessSafeToSpend` before the draft. `afterCents` is
the same search after the draft. Neither is a forecast balance. `ScenarioImpact.safeToSpend` keeps
the search result, which is not negative. On `PurchaseImpactResult` only, a checking debit that was
applied, whose search after figure is `0`, and whose amount is greater than `beforeCents`, sets
`afterCents` to `beforeCents - amountCents`. That negative is the excess over protected safe to
spend. A card purchase and an omitted method do not use it. The pair is not part of `scenarioHash`.

`POST /api/extension/pair/start` returns `{ code, expiresAt, personaId, requestId }`. The code
matches `XXXX-XXXX` from an alphabet without `I`, `O`, `0`, or `1`. The body has no bearer token.
`POST /api/extension/pair/complete` accepts `{ code }` and returns
`{ token, expiresAt, personaId, scope, requestId }`. `scope` is the literal `purchase_impact`.
`token` is 64 lowercase hex characters. `POST /api/extension/disconnect` returns
`{ revoked, requestId }`.

## Convex storage names

Convex documents use `accountId` where the domain type says `id`, because `_id` is taken. The API
layer maps the column back to `id` before it returns a `FinancialAccount`. Session-scoped tables add
`sessionId`. The domain account type does not have `sessionId`. The engine stays session-agnostic.
The handler does not.

## Strategy comparison

`StrategyComparison` is additive. `FundingPlan` is unchanged, so `CONTRACT_SCHEMA_VERSION` stays
`2026-10-24.1`. `createPlanResponseSchema.comparison` is optional. When it is present, `eligible`
holds at most five ranked candidates and `rejected` holds the rest. `reasonCodes` are
`blocked_by_policy`, `insufficient_liquidity`, `settlement_too_late`, `unapproved_credit`,
`unfavorable_cost`, `portfolio_risk`, and `insufficient_data`. `costBreakdown` values are cents and
sum to `estimatedCostCents` when that total is non-null. `facts` are deterministic sentences. A
model may rephrase them and must not add a dollar amount. `US_EQUITY:NVDA` cannot appear on an
eligible row. When `eligible` is empty, `headline` is `No feasible strategy under these constraints`
and `recommendedId` is null.

## Activity feed

`GET /api/activity` returns `ActivityFeedResponse`: `events`, `nextCursor`, `snapshotVersion`, and
`requestId`. Events are oldest first. `eventType` is the stored audit name. `title` is a label.
`tone` is `recorded`, `pending`, `failed`, or `denied`. `externalReference` is present only when a
provider run stored one. `details` is a flat record of strings, numbers, booleans, and null. It does
not carry `result.text`, an email, or a secret. The route is read-only. An `Authorization: Bearer`
header is `403` before the cookie is read, the same as the other non-purchase routes.

## Scenario preview

`lib/contracts/scenarioPreview.ts` is the dry-run wire for `POST /api/scenario-preview`.
`CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. Nothing stored gained a field. The function that
fills the body is `evaluateScenarioImpact` in `@/lib/finance`. The field-by-field rules, including
debit and credit-card purchases, are `docs/scenario-evaluator.md`.

`ProposedChange` is a discriminated union: `payroll_delay`, `checking_floor`, `savings_floor`,
`expense`, `market_stress`, `borrowing_apr`, `purchase`. Amounts are integer cents. Dates are
`YYYY-MM-DD`. `market_stress.dropRatio` is `0`, `0.1`, `0.2`, or `0.3`. A `purchase` change carries
a `PurchaseDraft` plus an optional `paymentMethod` of `checking` or `credit_card`.
`toPurchaseImpactResult` in `@/lib/finance` turns that preview into `PurchaseImpactResult`.
`POST /api/purchase-impact` is the caller. A bearer token loads the workspace through
`readPurchaseImpactWorkspace` and never receives the demo session secret.

`ScenarioImpact.lanes.optimized` is null when the hypothetical plan is infeasible. `purchase` is
null when the changes contain no purchase. `strategy.persisted` is the literal `false`.
`safeToSpend.beforeCents` and `safeToSpend.afterCents` are the protected-lane search before and
after the draft, or null when checking is not verified. They are not forecast balances and they are
not hashed. The HTTP success body adds `requestId`, `clientNonce`, and `clamps`. Those three are not
part of `scenarioHash`.
