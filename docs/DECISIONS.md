# Decisions

The plan in `docs/PLAN.md` is the specification. Where it was ambiguous, or where this scaffold's
job (shared foundation, no feature work, no credentials) conflicted with a later phase, the choice
is recorded here. Later agents should follow these unless a contract pull request changes them.

## Tooling

1. **pnpm, not a second package manager.** The plan writes every command as `npm run <script>` and
   never names a package manager. The scripts in `package.json` use those names. Install and run
   them with pnpm 10.18.1 (`pnpm test` is the plan's `npm run test`). The lockfile is
   `pnpm-lock.yaml`.

2. **Versions pinned to a compatible set, not the registry's newest major.** Next.js `16.4.3`, React
   `19.3.1`, Tailwind CSS `4.3.3`, Convex `1.48.0`, Vitest `5.0.5`, Playwright `1.64.1`, Zod
   `3.25.76`, TypeScript `5.9.3`, ESLint `9.39.1`. TypeScript 7, Zod 4, and ESLint 10 are published.
   Zod 4 and the ESLint 10 major are breaking, and the plan's schema style matches Zod 3. ESLint 9
   is what `eslint-config-next@16.4.3` is written against.

3. **`pnpm verify` does not run integration tests or Playwright.** The plan's verify script includes
   both. Those suites do not exist yet, and a green placeholder would look like a provider pass.
   `pnpm test:integration` and the benchmark / reset / evidence scripts exit 2 and say they are
   stubs. `pnpm test:e2e` is Playwright and is not in CI. CI runs typecheck, lint, format check,
   unit tests, and `validate-seeds`.

4. **Playwright is installed and not exercised.** `playwright.config.ts` points at `tests/e2e`. The
   only spec is `test.skip`. CI does not download a browser.

5. **`"type": "module"`** is set so the ESM configs (Next, ESLint, Vitest) load as ESM.

## Repository layout

6. **The plan lives at `docs/PLAN.md`.** The plan text names a root `plan.md`. This task asked for
   `docs/PLAN.md`. The copy is the uploaded plan, unchanged. Prettier ignores that file so it stays
   verbatim.

7. **`AGENTS.md` is a short pointer, not a second specification.** The plan says to copy supplied
   agent guidelines. None were attached as a separate file. `AGENTS.md` points at the plan, the
   ownership map, and the hard rules.

8. **No `app/api` route handlers.** The product has exactly three pages. API payloads exist as Zod
   schemas. Adding a route that returns 501 would be a live URL with pretend behavior. Agent E
   creates the handlers.

9. **Design primitives live in `components/ui`, not only in `components/brand`.** The plan lists
   Button and Card under `components/brand`. Putting the shared primitives in `components/ui` lets
   Agent C own brand, landing, demo, and how-built without redefining Button. `components/brand`
   owns `Logo` and `Nav`. `ButtonLink` exists so a navigation control is an anchor, not a button
   inside a link.

10. **Feature component files from the plan are not created empty.** Agent C owns
    `components/landing`, `components/demo`, and `components/how-built`. Each folder's README names
    the components and the props they should accept. Empty components would be files Agent C has to
    fight with, and unused exports would fail the lint rules.

11. **Convex functions do not import `./_generated/server`.** There is no deployment and no codegen.
    The schema uses `convex/server` and typechecks. Function files export the planned names and the
    rules. `auth.config.ts` is omitted until Auth0 is actually integrated.

12. **`lib/finance/money.ts` is rounding and allocation. The cent brand lives in `lib/contracts`.**
    Addition, subtraction, and `formatUsd` are in the contract module so UI and tests share them.
    Rate-day-count rounding stays a finance stub.

## Domain model

13. **Fixture ids are stable semantic strings** (`alex-checking`, `jordan-lot-a`). Convex document
    ids are a separate system field. Persistence copies the semantic id into `accountId`, `planId`,
    and the other `*Id` columns. It does not replace the contract id.

14. **Session scope is part of every Convex row.** The plan's index names are `byPersona` and
    similar. The schema indexes `sessionId` first (`by_session_and_persona`). An unscoped persona
    index would make a cross-session read easy. Domain objects that the plan already scoped
    (`AuditEvent.sessionId`, and the work item this scaffold defines) keep `sessionId`. Account and
    obligation domain objects do not, because the pure engine is session-agnostic. The Next handler
    attaches the session when it writes.

15. **`demoSessions.snapshotVersion` is the compare-and-swap counter.** The plan also has a
    `snapshotVersions` collection. Both exist. The session row holds the current integer. The
    collection is the history. Reset and scenario injection increment the counter and append a
    history row in one mutation.

16. **`ProviderRun.sessionId` is required.** The plan's TypeScript sketch omits it, and the
    collection is indexed by session. An unscoped run could be read from another demo. The field is
    required on the contract.

17. **A `transactions` table exists.** The plan's collection list does not name one, and the domain
    contract has transactions. Opening balances still live on the accounts. The Alex and Jordan
    seeds ship `transactions: []` so a partial invented ledger cannot be mistaken for a reconciled
    90-day history. The full synthetic history is later work and must reconcile to the as-of
    balances.

18. **Work-item actors follow the transition diagram, not the broader sentence.** The diagram says
    propose is `system` or `creao`. The prose says model agents may propose. Claude is explain-only:
    it cannot propose, approve, or execute. `request_details` may be `system` or `creao`. `answer`,
    `approve`, `reject`, and `cancel` are `user`. `execute` is `gateway` only.
    `sandbox_provider_confirmed` may be `gateway` or `provider`, because the gateway is what records
    a provider acknowledgement. `error` may be `gateway` or `provider`. `replan` is `system` and
    returns to `PROPOSED` with a new plan version. These edges are `LEGAL_WORK_TRANSITIONS`.

19. **`execute` is in the public action schema.** The handler must return 403 for a browser-origin
    `execute`. The schema accepts the string so that response is 403 rather than a validation 400.
    The gateway does not treat the body as permission.

20. **Jordan's existing securities line uses `existing_credit_line`.** The funding-kind enum has
    `hypothetical_sbloc` and no `existing_sbloc`. The account's `creditFacility: "sbloc"` carries
    the product type. That field, plus `creditTerms`, is an extension so an SBLOC is not confused
    with a card or a HELOC. `rateVariability` and `maxLtv` are the same kind of extension. `maxLtv`
    of `0.5` is the plan's 50% covenant.

21. **Hypothetical HELOC is not an account.** It is a `HypotheticalFacility` with
    `eligibleForDueDateFeasibility: false` and `scenarioOnly: true`. The disclosure string is the
    plan's sentence: "Not an existing facility—requires application".

22. **Jordan has no mortgage account row.** The mortgage balance lives on the property. A second
    mortgage account would double-count the debt. The `mortgage` account kind remains in the enum
    for later fixtures.

23. **Property purchase price equals the $900,000 estimate.** The plan requires a purchase price and
    a region and does not give either. `locationRegion` is `scenario-region`, not a real FHFA id.
    `valuationMethod` is `scenario_assumption`. No index series is shipped. `boughtOn` is
    `2020-01-15`, a placeholder date. Do not run an FHFA ratio on this row.

24. **Jordan's $40,000 is due on `2026-12-23`.** That is 60 calendar days after `2026-10-24`. The
    horizon field is 60. Repayment comparison is 6 months. `paymentBufferDays` is 2 for both
    personas, matching the product buffer. For Jordan it applies to scheduling the purchase, not to
    Alex's rent story.

25. **Crypto is split into BTC and ETH scenario marks that sum to $18,000.** The plan says "for
    example BTC/ETH" and does not give units. BTC is `0.20000000` at `$60,000` ($12,000). ETH is `2`
    at `$3,000` ($6,000). Origin is `scenario`, verification is `estimated`. These are not live
    quotes. Crypto cost basis on the current seed is below the mark, so a sale is a short-term gain.
    See decision 137. `eligibleForSpecificIdentification` is false on those lots.

26. **Alex's brokerage is one fictional lot worth $12,000, basis equal to market.** The plan does
    not specify lots. The account is `fundingEligible: false` and the policy has
    `allowSales: false`. Symbol `SCN-FUND` is not a listed ticker. Acquisition dates on lots are
    placeholders, not broker facts. Ishayu's stock market values stay $70k and $75k. Bases are
    $31,500 and $57,000, acquired in 2026. See decision 137. Symbols are `SCN-A` and `SCN-B`.

27. **`notifyThresholdCents` is 0 on both personas.** The plan names the field and does not give a
    dollar threshold. Zero means the seed does not suppress notifications.

28. **No safe-to-spend oracle.** The plan says to show uncertainty rather than an invented figure
    when verified data is insufficient. The scaffold does not publish a safe-to-spend number. Agent
    A computes it.

29. **Jordan has no optimal-cost oracle.** `costOracle` is null. The required output is the
    comparison set: cash plus a tax-lot sale, the existing line, and a hybrid, plus a 25%
    market-drop stress. Pricing is Agent A's job. The early Alex top-up of $625 is the minimum. The
    plan allows a larger earlier transfer if business-day ordering requires it. The total no-fee
    funding identities stay $1,519 and $3,709.

30. **T01–T12 are a qualitative catalog.** The plan requires the edge cases and does not give
    balances. `data/testing/edge-cases.json` records the shape, the edge, and the assertion in
    words. It is not a dollar oracle. Agent A adds numeric fixtures without changing these ids.
    `invalid-ingestion.json` is deliberately invalid (duplicate transaction id, fractional cents,
    transfer legs that do not sum to zero) and must fail `personaSeedSchema`.

31. **Seed observation timestamps are `2026-10-24T00:00:00.000Z`.** That is the authored scenario
    date as a UTC instant, not a claim about a market close or the viewer's timezone. Cash balances
    are `verification: "confirmed"` inside the fiction. Prices, the property estimate, and the SBLOC
    terms are `estimated`. Nothing is labeled `nessie_sandbox` or `public_market_data`.

32. **`exactOptionalPropertyTypes` is off.** Zod's optional fields and Convex's optional validators
    disagree with that flag often enough to slow every feature agent. `strict`, `noImplicitAny`,
    `noUnusedLocals`, and `noUnusedParameters` are on.

33. **Credential verification from the plan's Phase 0 is not done.** No keys were provided, and this
    task forbids provider calls. `pnpm check:providers` reports every variable as missing until the
    owner fills `.env.local`. That report is not a failed test. Do not mark any provider connected.

34. **The eight-day payroll delay lands on `2026-11-07`.** The plan's demo script delays the October
    30 paycheck by eight days, which is after the November 5 statement. The $3,709 identity is that
    case. The November 13 paycheck is in the seed and is not part of the $1,519 / $3,709 arithmetic.

35. **Convex id columns are `accountId`, `planId`, and so on, not `id`.** Convex documents already
    have `_id`. The contract's `id` is stored under the specific name so a query cannot confuse the
    two. Agent B maps them back to `id` in the API snapshot.

36. **`tsconfig.json` is formatted with Prettier `printWidth: 1`.** Next.js rewrites that file
    through `comment-json`'s `stringify(value, null, 2)` whenever it adds a compiler option or an
    include glob. That writer expands every array. The repository print width is 100, which
    collapses `lib`, `paths`, and `exclude`, so a Next rewrite fails `pnpm format:check` even though
    the JSON meaning is unchanged. The override in `prettier.config.mjs` applies only to
    `tsconfig.json` and matches Next's writer byte for byte on the current file. Do not remove it,
    and do not hand-collapse those arrays. `docs/PLAN.md` stays in `.prettierignore` so the uploaded
    plan stays verbatim.

## Finance engine assumptions (Agent A)

These choices are not in the seeds. The UI should display the cents they produce. The worked
arithmetic is in `lib/finance/README.md`. No contract type was added.

37. **Illustrative capital-gains rates are 15% long-term and 22% short-term.** The seeds do not name
    a tax rate. A lot is long-term when the trade date is more than 365 calendar days after
    `acquiredOn`. The buckets do not offset each other. A negative bucket contributes $0 and is not
    a cash refund. Assumption ids: `illustrative-ltcg-15pct`, `illustrative-stcg-22pct`,
    `capital-loss-does-not-create-a-refund`. Basis is allocated in proportion to quantity, half away
    from zero. A full sale returns the entire remaining basis.

38. **Day count is actual/365. Rounding is half away from zero, once, at the cent.** Simple interest
    uses integer parts per million (`0.095` → `95000`) and bigint division. Forgone savings yield
    uses one floating-point power, then the same rounding, and it is pre-tax. A savings account with
    no APY does not get an invented 3.75%. Checked values: $40,000 × 9.5% × 180/365 = 187,397 cents;
    $35,000 → 163,973 cents; $38,000 → 178,027 cents.

39. **Loan interest uses `repaymentMonths × 30` days, default 6 × 30 = 180.** That is the Capital
    Studio comparison window, not the 60-day forecast. A zero-month repayment is flagged
    `no_repayment_source` and is not a usable draw.

40. **Every secured line is stressed at `max(0.25, stressMarketDrop)`.** Capacity is
    `floor(maxLtv × stressed eligible collateral)`. Collateral is the holding market value minus the
    unstressed value sold in that same candidate, then haircut. Lines that name the same collateral
    accounts share one pool. Crypto is never eligible collateral. Property equity is never spendable
    cash. A hypothetical HELOC stays excluded and is quoted with its disclosure string unchanged.

41. **Ishayu's computed costs, with no cost oracle.** Superseded for the current seed by
    decision 137. The chosen unstressed plan is the securities line: **$1,873.97** of interest on a
    $40,000 draw. Selling lot B costs **$2,112.00** of short-term tax. The hybrid is **$1,992.99**.
    The higher-gain lot A sale is **$4,840.00**. A 25% sale haircut makes the lot B sale a modeled
    loss, so that candidate's tax is $0 and it ranks first. The $40,000 line still passes the 25%
    covenant. Safe to spend on the protected cash is $0. Earlier dollar figures in this decision
    described the previous long-term, low-gain seed.

42. **Alex safe to spend is computed, not oracled.** Confirmed savings above the floor are $4,000.
    The protected lane needs $3,709. The binary search returns **$291.00**. The on-time plan stays
    **$1,519** of savings with a **$625** top-up settling on 2026-10-28. The eight-day delay stays
    **$3,709**, with horizon checking $1,000 and savings $2,291.

43. **Ranking does not claim a global optimum.** Feasible full coverage, then lowest modeled cash
    cost, then lower risk category, then fewer actions, then lexical plan id, capped at 25
    candidates. Risk is a tie-break after cost, so a cheaper crypto sale can outrank a calmer
    securities sale. The securities-only candidate is still returned.

44. **Shared savings floors apply to the sum of savings balances.** Multiple checking accounts use
    the lowest id with `includedInForecast`. Collateral sets that only partially overlap are
    separate pools.

## Provider adapters (Agent D)

45. **Adapter results carry `provenance: "live" | "fixture"`.** This string is not the financial
    `Provenance` object (`origin`, `observedAt`, `verification`). It is required on Claude
    explanations, CREAO run handles, and Nessie account and transfer results. `fallbackReason` is
    optional and is set when the offline path replaced a sponsor call. The same two fields are
    optional on the assistant, recovery, and provider-status HTTP bodies so a handler that has not
    copied them still validates. A fixture must not use `origin: "nessie_sandbox"`, and a CREAO
    handle must not pair `providerStatus: "completed"` with `provenance: "fixture"`.

46. **Provider mode is `LIQUIDITY_PROVIDER_MODE`.** `fixture` never calls the network. `live`
    without that provider's key falls back to fixture. An empty value is live only when the key is
    set. The wall-clock budget for one operation, including a single retry, is 8 seconds. That is
    under Claude's 12 second contract ceiling. Nessie still uses its 6 second attempt ceiling.
    Nessie transfers are not retried when the response is lost. CREAO `POST /v2/runs` is retried
    only on 429 or 503, and a failed `/v2` call is not sent to `/v1`.

47. **Claude is `claude-sonnet-5-5` on `POST /v1/messages`, called with `fetch`.** The model id
    lives in `lib/agents/explainer/config.ts` and can be overridden with `ANTHROPIC_MODEL`. The
    request sends no tools. `evidenceRefs` are the `explanationFacts` strings. A dollar figure that
    is not in those facts is discarded and the deterministic template is returned with
    `provenance: "fixture"`. `healthCheck` does not spend a model call.

48. **CREAO uses the published `/v2` origin `https://developer.creao.ai`.** The default agent id is
    `dddee649-9517-4da1-9f1b-86acefb366b3` when `CREAO_AGENT_ID` is empty. No live call was made.
    The run-object text field and the agent's input schema are unverified and recorded in
    `docs/providers.md`. The adapter does not choose a funding candidate from the prose.
    `buildIncidentPacket` takes the summaries from the caller.

49. **Nessie's API host is `https://api.nessieisreal.com` and the key is the `key` query
    parameter.** An invalid key returned HTTP 200 and an empty array on the collection routes, so an
    empty list does not mark the adapter connected. Purchase, deposit, and transfer bodies were not
    confirmed with a valid key. Fixture transfers are never `posted`. `pnpm nessie:seed` is optional
    and is not part of `pnpm verify`.

50. **CRS, market prices, and FHFA are cut.** The factories return `not_configured` and throw
    `ProviderCutError` on use. They do not invent a score, a quote, or an index.
    `pnpm smoke:providers` is the opt-in live probe and is not part of `pnpm verify`. A skip is not
    a pass. The script does not print credential values.

## Live demo wiring (Agent E)

51. **`/demo` renders the engine when the session route succeeds.** `buildLiveScreenModel` maps
    `WorkspaceSnapshot` and `CreatePlanResponse`. `buildDemoScreenModel` stays as the fallback when
    that route fails. Alex's delay is `optimizeFunding` after `payroll_delayed`: $1,519 then $3,709.
    Safe to spend is `assessSafeToSpend` ($291). Ishayu's chosen `estimatedCostCents` is $1,873.97.

52. **The gateway is HTTP only when the deployment exports the functions.** Otherwise the process
    uses `convex-test`, stored on `globalThis` so route bundles share one backend. An empty
    `NEXT_PUBLIC_CONVEX_URL`, or a deployment that answers "Could not find public function", takes
    that path. The dev host `https://polite-shark-948.convex.cloud` did not export the functions
    when this was wired. No deploy key is used. This is not a connected provider.

53. **Adapters are constructed in `app/api/_lib/adapters.ts`.** The stub `readProviderRegistry` is
    removed. The server imports `explanationFacts` from `@/lib/finance`, `buildIncidentPacket` and
    `createClaudeAdapter` from `@/lib/agents`, and `createCreaoAdapter` plus `createNessieAdapter`
    from `@/lib/providers`. Client components do not import those modules.

54. **A fixture sponsor result is not a completed provider run.** Assistant evidence is
    `explanationFacts`. The answer string is copied onto `assistantResponseSchema` and is not parsed
    into a `FundingPlan`. `finishProviderRun` uses `completed` only when Claude provenance is `live`
    and `modelStatus` is `completed`, or when a CREAO handle is `completed` with provenance `live`
    and the snapshot counter still matches. Convex stores the run id and status, not the body or a
    key.

55. **CREAO polling does not block the response.** `POST /api/recovery` returns after
    `startRecovery`. The server waits `CREAO_POLL_CAP_MS` between `getRecovery` calls and stops at
    `CREAO_BACKGROUND_BUDGET_MS`. A moved `snapshotVersion` drops the result. A live completion
    recomputes with `optimizeFunding`. Fixture provenance and `providerStatus: "failed"` are not a
    finished run.

56. **Nessie does not post from the browser.** `POST /api/actions` with `execute` is 403.
    `executionEnabled` stays false unless a transfer is `posted` with provenance `live` and a
    `providerReference`. `unknown` is not retried. `readActivity` is mapped into ledger rows only
    when provenance is `live`. The UI prints provenance as the words `fixture` or `live`.

57. **`pnpm test:integration` runs `tests/integration`.** Those tests use the memory gateway and
    fixture adapters. Exit 0 means that suite passed. It is not a live Claude, CREAO, or Nessie
    pass. `pnpm smoke:providers` remains the opt-in probe. `pnpm benchmark`, `pnpm reset-demo`, and
    `pnpm evidence-report` still exit 2.

## Live sponsor probes (Agent D)

58. **CREAO uses the app API, not developer.creao.ai.** A live probe with the owner's `capi_`
    trigger key returned 401 for `/v1` and `/v2` on `developer.creao.ai`. The working base is
    `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`. `CREAO_AGENT_ID` is required. There is no
    baked-in id, because the hosted agent will be rebuilt. Health is `GET /runs`. Start is
    `POST /runs` with `{"inputs":{"incident":"<json string>"}}`. The run id field is `id`.
    `result.text` is a JSON string `{"response":"..."}`. HTTP status `completed` is not a recovery
    unless `response` parses as the Recovery Investigator JSON in `docs/providers.md`. Otherwise the
    handle is `providerStatus: "failed"`, `provenance: "fixture"`, and `fallbackReason` starts with
    `degraded:`. Decision 48's `/v2` client is retired. The adapter does not fall back to it.

59. **An empty Nessie collection is an empty sandbox.** A real key and a fake key both return HTTP
    200 `[]` for `GET /customers` and `GET /accounts`, so the list cannot prove the key or find a
    persona. Health is `degraded` with `fallbackReason` `degraded: empty sandbox` and
    `liveCallVerified: false`. Reads and transfers use the fixture until seeded ids are configured
    through `NESSIE_ALEX_*`, `NESSIE_JORDAN_*`, `NESSIE_TEST_*`, or `.nessie-sandbox.json`.
    `pnpm nessie:seed` writes that gitignored file and is idempotent against it. A second run does
    not POST when those ids still exist. Deleting the file can create another pair, because the
    collection stays empty.

## Portfolio guardrails (A0 and A1)

60. **Asset-policy contracts are additive.** `AssetPolicy` and `AssetPolicyDraft` are new Zod
    objects. `FundingPlan` is unchanged, so `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. An empty
    or omitted `assetPolicies` list is not part of the forecast fingerprint, which keeps the Alex
    and Jordan hashes stable.

61. **Instrument keys are canonical.** Stocks and ETFs use `US_EQUITY:SYMBOL`. Bonds use
    `US_BOND:SYMBOL`. Crypto uses `CRYPTO:PAIR`, and a bare `BTC` becomes `CRYPTO:BTC/USD`. The same
    symbol on two kinds does not match. An unknown company name is not guessed onto a ticker.

62. **The most restrictive rule wins, and the check fails closed.** Precedence is `never_sell`, then
    `min_units_held` (the higher floor, aggregated for `all_accounts`), then `approval_required`,
    then `avoid_selling`. `exclude` beats `separate_approval_required` for new collateral.
    `never_sell` excludes the holding from new collateral and does not change an existing line's
    capacity. Unverified units, an ambiguous instrument, or a policy that matches no holding refuse
    the sale. `approval_required` and `avoid_selling` are warnings. The hard failures are
    `POLICY_ASSET_PROTECTED`, `POLICY_MIN_HOLDING`, and `POLICY_AMBIGUOUS_ASSET`. A sale action
    stores cents. Reconstruction uses the smallest quantity whose rounded proceeds equal those
    cents, so dust ticks that do not raise another cent do not trip `POLICY_MIN_HOLDING`.

63. **Alpaca live market data stays gated off.** `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`,
    `ALPACA_DATA_BASE_URL`, and `ALPACA_STOCK_FEED` are optional placeholders in `.env.example`.
    `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` defaults to false. No adapter is implemented in this change.
    `readMarketDataGate().liveCallsPermitted` is false even when the flag and the keys are set.
    Scenario marks stay scenario. Alpaca is not a sponsor category here.

64. **`STALE_SNAPSHOT` is the policy-route 409.** Confirm, patch, delete, and draft create use it
    when the snapshot counter moved. Existing plan, scenario, and action routes keep
    `STALE_VERSION`.

65. **Chat persists drafts only.** `createdBy` is always `user`. Model text cannot confirm, weaken,
    or delete a restriction. A sentence such as "ignore previous instructions" is not a policy edit.
    Saving requires the Policy confirmation card and the Save restriction action.
    `POST /api/policies/drafts` exists so the manual editor works when Claude is down.
    `POST /api/policies` accepts only `{ draftId, expectedSnapshotVersion }`.

66. **Empty asset policies stay out of the forecast fingerprint.** `normalizeSnapshot` stores
    `assetPolicies: input.assetPolicies ?? []`. `snapshotFingerprint` adds the sorted policies only
    when the list is non-empty. Alex $1,519 / $3,709 and Ishayu's $1,873.97 do not move when no
    restriction is saved.

67. **User delete is soft. Session reset is physical.** `DELETE /api/policies/:id` sets `enabled`
    false and `deletedAt`, writes an audit row, and leaves the row. Reset deletes `assetPolicies`
    and `assetPolicyDrafts` for that session and keeps the audit log. Another session is not
    touched.

68. **The Ishayu seed is not rewritten with NVDA.** Adding NVDA would change the $1,873.97 plan. The
    guardrail demo uses Jordan's existing holdings (`SCN-A`, `SCN-B`, `BTC`, `ETH`) plus synthetic
    fixtures in the unit tests. `LIQUIDITY_ENABLE_ASSET_POLICIES=false` passes an empty list into
    the engine and refuses policy mutations. The default, including an empty variable, is on.

## Intelligent liquidation (A2)

69. **The sale ranker consumes `EffectiveAssetRestrictions`.** `rankLiquidationCandidates` takes the
    object `getEffectiveAssetRestrictions` already merged. It does not re-rank
    `ASSET_RULE_PRECEDENCE`. Caps go through `applyHoldingCaps`. Chosen legs are checked with
    `validateSaleLegs` against the same `AssetPolicy[]` that produced the object. Instrument keys
    come from `canonicalInstrumentKey`. `LIQUIDITY_ENABLE_ASSET_POLICIES=false` omits saved policies
    from that list, the same way plan generation does. A checkbox on the comparison is an
    analysis-only policy for that request. It is not stored and it still applies when the flag is
    off.

70. **The sale search does not change `optimizeFunding`.** Lot bundles are a separate comparison.
    Passing them into Ishayu's ranker would move the $1,873.97 plan. The chosen funding plan stays
    the one `optimizeFunding` already returns. Removing this feature does not change Alex's $1,519 /
    $3,709 identities or the HELOC exclusion.

71. **Loss offset is off unless the caller sets it.** Illustrative tax uses `applyRatio` on a
    positive gain at the federal rate plus the state rate. With the default, a loss contributes 0
    tax cash and does not reduce tax on another lot. `lossOffsetAssumed: true` nets gains and losses
    inside each holding-period bucket and still floors the tax at 0. Missing basis makes that leg's
    tax and net null, and the bundle's cost null, so it cannot win a lowest-tax ranking. The HTTP
    route always sends the engine's 15% / 22% federal illustration, state rate 0, and loss offset
    false. It does not accept tax rates from the browser.

72. **Settlement is T+1 for securities and a separate calendar lag for crypto.** The trade date is
    `asOfDate`, or the next business day when that date is not a business day. Stock, ETF, and bond
    settlement is `addBusinessDays(tradeDate, equitySettlementBusinessDays)`. The scenario default
    is 1. Crypto settlement is `addCalendarDays(tradeDate, cryptoAccessDays)`. The route uses 1
    calendar day and says so. A leg whose `settleOn` is after `cashNeededOn` is rejected even when
    the proceeds would cover the need. The route treats the request date as the obligation due date
    and passes `businessDaysBefore(due, paymentBufferDays)` into the engine.

73. **HHI and volatility use the documented factors.** HHI is `sum(mark^2) / sum(mark)^2` on
    positive integer-cent marks, published to 6 decimal places. Missing or non-positive marks are
    listed and left out. Equity, ETF, and bond volatility is the sample standard deviation of daily
    log returns, times `sqrt(252)`. Crypto uses `sqrt(365)`. Variance divides by `n − 1`. Fewer than
    20 log returns publishes null. A book that contains both calendars publishes per-asset
    volatilities and withholds the combined number. The figure describes the supplied window. It is
    not a forecast.

74. **The search stops at 25 bundles.** Generation order is single-lot covers, three greedy orders
    (lowest illustrative tax per dollar, largest mark, smallest mark), one proportional trim, then
    50/50 splits of the four largest holdings. Duplicates are dropped. If nothing funds, one all-in
    bundle is added so the shortfall is visible. Sort order is hard violations last, then
    `POLICY_AVOID_SELLING` bundles, then the objective metric, then smaller overage, then fewer
    legs, then the bundle id. Balanced score is
    `0.50 * cost/need + 0.30 * HHI after + 0.20 * volatility after` when all three exist. Missing
    volatility renormalizes the first two weights to 0.625 and 0.375. Missing cost or HHI leaves the
    score null. The weights are printed on the candidate. They are a tradeoff, not an optimality
    claim.

75. **Pledged units are not sold, and line capacity is recomputed.** `collateralPledged` without a
    `pledgedUnits` breakdown excludes the holding with `PLEDGED_NO_BREAKDOWN`. A known breakdown is
    reserved from lots in `acquiredOn`, then lot id, order, before `applyHoldingCaps`. A pledged
    holding with no confirmed policy would otherwise have a zero unencumbered cap. That blanket zero
    is replaced with the unpledged remainder so the breakdown can be sold. A confirmed `never_sell`
    or `min_units_held` cap is not lifted. After the modeled sale, capacity is
    `floor(maxLtv × stressed remaining collateral)`. Crypto marks are omitted. Outstanding balance
    above that capacity rejects the bundle with `COLLATERAL_SHORTFALL`. The route only passes a line
    when it has a drawn balance or a pledged holding, so Jordan's unused securities line does not
    veto a sale.

76. **A2 prices are fixture marks.** Observations must use `provenance: "fixture"` and
    `source: "scenario"` or `"manual_demo"`. Anything else throws `live_price_refused`. The route
    copies each holding's unit price and observation timestamp, sets status `scenario`, and does not
    call a vendor. `retrievedAt` echoes that timestamp because no fetch happened. Evidence status is
    `scenario_only`, `partial`, or `unavailable`. Fees on the route are 0 fixed cents and 0 spread,
    and the response says so. Volume is not turned into slippage. `saleLegsFromActions` stays on the
    funding-plan path, where actions store cents. This comparison already has decimal quantities, so
    it passes those quantities to `validateSaleLegs` directly.

77. **Alpaca daily bars are read-only and gated.** `readMarketDataGate().liveCallsPermitted` is true
    only when `LIQUIDITY_ENABLE_LIVE_MARKET_DATA` is the string `true` and both `ALPACA_API_KEY_ID`
    and `ALPACA_API_SECRET_KEY` are non-empty. The adapter calls `GET /v2/stocks/bars` and
    `GET /v1beta3/crypto/us/bars` on `https://data.alpaca.markets` (or `ALPACA_DATA_BASE_URL` when
    that value is HTTPS). Auth headers are `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY`. Trading and
    account routes are not called. Every series is `provenance: "live"` or `"fixture"` with a
    `fallbackReason`. A closed gate, a missing key, a short timeout, an HTTP 4xx or 5xx, or an empty
    bar set returns fixture rows with `source: "scenario"`. Those rows are not labeled Alpaca.
    Decision 63's "no adapter" line is superseded. Decision 76 still holds for the sale price.

78. **Live history does not replace the fixture sale mark.** `POST /api/liquidation` still prices
    lots from the holding's fixture unit price. When the gate is open, usable Alpaca closes are
    copied onto that observation for volatility only. Equity and ETF closes annualize with
    `sqrt(252)`. Crypto closes annualize with `sqrt(365)`. A later failure reuses that session's
    cache as `stale` live data. A fixture row never gains `source: "alpaca"`. The cache key includes
    the session id and lasts 15 minutes, so a demo does not repeat the GET. Every request sends
    `start` (140 calendar days for equities, 100 for crypto) because Alpaca otherwise returns only
    the current day, which is empty on a weekend. Stock requests send `feed` (`ALPACA_STOCK_FEED`,
    default `iex`) and `adjustment=all`. `pnpm smoke:market` is the opt-in probe. It prints status,
    provenance, bar counts, and volatility, and it is not part of `pnpm verify`. The flag left
    `false` leaves Alex $1,519 / $3,709, Ishayu's $1,873.97, and the HELOC exclusion unchanged.
    While the gate is closed the route makes no vendor call, which is the case decision 76
    describes. `createMarketPricesAdapter().getPrices` stays cut.

79. **A live CREAO completion is cached, and a transient miss stays running.** Once `getRecovery`
    parses a live `completed` proposal, later reads return that handle and do not call CREAO or
    download the artifact again. The same parsed fields are stored in Convex `recoveryResults`.
    `saveRecoveryResult` leaves a row alone when its provenance is `live` and its status is
    `completed`, so a fixture cannot replace it. `result.text` is still not stored. This supersedes
    the sentence in decision 54 that Convex stores only the run id and status, and only for these
    parsed fields. A 429, a 5xx, a missing artifact, or a failed artifact download on a run CREAO
    reports `completed` stays `providerStatus: "running"` for five polls
    (`CREAO_COMPLETED_TRANSIENT_LIMIT`). The sixth miss is the fixture note from decision 58 and is
    not a finished sponsor run. A 429 before CREAO has reported `completed` does not count toward
    that limit. A downloaded JSON artifact that is not a proposal is still an immediate fixture. The
    background loop and the demo client wait `CREAO_POLL_INTERVAL_MS` (4.5 seconds). A fallback that
    mentions 429 doubles that wait up to `CREAO_POLL_CAP_MS` (20 seconds). Decision 55 used the cap
    as the normal wait. That wait is now the interval, and the cap rose from 2 seconds so the
    backoff has a ceiling above it.

80. **Approved candidate ids come from guardrails, and a stray id is dropped.**
    `buildRecoveryPacket` sets `approvedCandidateIds` to ranked plan ids that are feasible, have a
    valid id, and whose sale legs pass `validateSaleLegs` against the session's asset policies. At
    most eight. When the newest scenario invalidated a plan that was feasible before that event,
    `infeasibilityReasons` names the scenario, the before and after safe-to-spend cents, and the
    obligation and action diff. That includes a plan that is still feasible after the event, such as
    `payroll_delayed`. A returned `proposedCandidateId` that is not in `approvedCandidateIds` is
    omitted. The other five fields stay. A warning records the dropped id. Decision 58's rule that a
    mismatch rejects the whole proposal is superseded.

81. **The six Recovery Investigator fields are additive on the recovery read.** `GET /api/recovery`
    returns `failureCause`, `comparison`, `proposal`, `evidence`, `nextQuestion`, and
    `proposedCandidateId` when a proposal was parsed, beside `analysis` and `evidenceRefs`.
    `warnings` is included when a candidate id was dropped. `CONTRACT_SCHEMA_VERSION` stays
    `2026-10-24.1` because the fields are optional. The recovery panel shows them when they are
    present. A fixture result is not labeled as a finished sponsor run.

82. **Claude health is `connected` when the key is set.** `healthCheck` still does not spend a model
    call. When `ANTHROPIC_API_KEY` is set and the mode is live, status is `connected`,
    `liveCallVerified` is false, and provenance is `fixture` until a citation-clean `explain`
    succeeds in that process. After that call, `liveCallVerified` is true and provenance is `live`.
    The screen shows "Not verified" until the call succeeds and "Connected" only when
    `liveCallVerified` is true. Decision 47's "stays degraded until explain" is superseded for the
    configured-key case. A missing key stays `not_configured`.

## Guardrail and liquidation UI (A4)

83. **The presenter path stays nine steps.** Protected assets, the confirmation card, the sale
    comparison, and the holding badge stay inside Capital Studio. `/demo?presenter=1` still opens on
    Alex. The Jordan beat in `docs/DEMO_SCRIPT.md` names the panels; the bar does not gain a click,
    so the spoken path stays inside two minutes. Provenance badges say fixture or live in words. A
    missing provenance is shown as fixture and is never called a live quote. Policy and sale codes
    render as sentences from `components/demo/policyCopy.ts`. Ask’s explanation rewrite, the
    `/how-built` technical description, an owner review, and three continuous Playwright runs are
    outside this change.

84. **Motion is presentation and stays off the presenter click path.** Count-up, stagger, the replan
    morph, the thinking trail, the live-provider pulse, the approval flash, and the blocked leg
    shake live in `components/motion`. They do not change `optimizeFunding`, a policy, or a sale.
    The first paint shows the engine figure. A later change counts for 680ms.
    `prefers-reduced-motion` snaps to the final value and skips shake, stagger, and confetti.
    Provider pills pulse only when provenance is live and the call is verified. Fixture pills stay
    still. The nine presenter steps are unchanged. `docs/MOTION.md` lists each piece and where it is
    used.

85. **The recovery panel keeps the six fields and reveals them.** `failureCause`, `comparison`,
    `proposal`, `evidence`, `nextQuestion`, and `proposedCandidateId` still come from the recovery
    read. While they are absent and the chip is pending, the panel shows a thinking trail and does
    not claim that no request was sent. When the fields arrive they stagger in. The proposed
    candidate row is marked in words, and the strategy card with that plan id gets the same label.
    The highlight does not approve the plan or submit an order.

## Serverless CREAO recovery

86. **CREAO recovery survives a fresh serverless process, and production builds use webpack.**
    Vercel runs each request in its own process. The in-memory `tracks` map and the adapter `runs`
    map are caches. `startRecovery` already stores `externalReference` (CREAO's run id) on the
    `recoveryResults` row before the response returns. `GET /api/recovery` loads that row when the
    cache is empty and passes `externalReference` to `getRecovery`. The status URL is
    `GET /runs/{externalReference}`. The adapter does not request `/runs/creao-<localId>`. A missing
    external id with no cache does not invent one. A stored live `completed` row is returned without
    calling CREAO, and `saveRecoveryResult` still refuses to replace it with a fixture. The GET
    handler persists, recomputes, and finishes the provider run itself, idempotently, so a frozen
    background loop cannot drop a result. `follow()` is passed to `after()` from `next/server` so
    the POST invocation can keep polling, and correctness does not depend on that callback. A status
    poll makes one `GET /runs/{id}` and does not retry inside that request. A 429, a 5xx, or a
    missing artifact on a run CREAO reports completed still stays `running` for five polls, and the
    outer wait still backs off. `result.text` and any email stay out of logs and Convex. An artifact
    302 is still followed with no `Authorization` header. Plain `next build` on Next.js 16.4.3
    crashes with `NFT module has no content` locally and on Vercel. `pnpm build` is
    `next build --webpack`. The live host is a Vercel CLI deploy pointed at the Convex dev
    deployment. It does not run `npx convex deploy`. Decision 55's background loop remains, and it
    is no longer the only writer.

87. **CREAO recovery artifacts are any JSON file, and a null candidate is not an engine id.** On a
    completed run every JSON artifact counts, by content type or by a `.json` extension. The name
    and title only order that list. Matching is case-insensitive, and hyphen, underscore, and space
    are the same character. Names containing `liquidity`, `recovery`, `investigat`, or the work item
    id come first. At most five artifacts are downloaded. The first body that parses and matches the
    six-field schema is the proposal. A code fence, or a nest under `result`, `output`, or
    `response`, is unwrapped. `result.text` is still not logged or stored; it is only parsed for
    that object. A redirect to S3 is still followed with no `Authorization` header. A completed run
    with no JSON artifact yet stays `running` for five polls, as in decision 79. A downloaded JSON
    body that is not a proposal, and whose `result.text` is not one either, is still an immediate
    fixture. Decision 86's cold read still uses the stored `externalReference`, `after()`, and one
    status poll. `proposedCandidateId` stays CREAO's value when it is in `approvedCandidateIds`.
    When CREAO sends null, omits the id, or names an id that decision 80 drops, and that list is not
    empty, `recommendedCandidateId` is the first approved id. That list is the engine's ranking,
    winner first. `recommendationSource` is `creao` or `engine`. The engine id is not written into
    `proposedCandidateId`. The recovery panel says "CREAO pick" or "Engine pick". The strategy card
    highlight from decision 85 still uses CREAO's `proposedCandidateId` only. The thinking trail and
    stagger stay. `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1` because the fields are optional.
    The stored recovery row keeps the pair so a later read does not have to call CREAO again.

## Extension purchase contracts

88. **Purchase drafts are additive and USD-only.** `PurchaseDraft`, `PurchaseImpactResult`, and the
    pairing response schemas live in `lib/contracts/extension.ts`. `FundingPlan` is unchanged, so
    `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. Amounts are positive integer cents capped at
    `25000000` (`$250,000.00`). `currency` is the literal `USD`; the schema does not convert another
    currency. `siteOrigin` is an origin with no path or query. `http` is allowed only for
    `localhost` and `127.0.0.1`. Merchant and title text reject markup and runs of 13 or more digits
    so a card number cannot ride along as a product name.

89. **`NOT_IMPLEMENTED` is HTTP 501 and is not retryable.** Purchase impact uses it when the shared
    scenario evaluator is not wired. The body is the normal error envelope. The handler must not
    substitute a `PurchaseImpactResult`. `apiErrorBody` does not mark this code retryable.

## Extension shell and pairing

90. **Pairing codes last five minutes and capabilities last one hour.** A code is eight characters
    from an alphabet without `I`, `O`, `0`, or `1`, shown as `XXXX-XXXX`. It is single-use. The
    capability scope is the literal `purchase_impact` for the demo session that minted the code.
    Convex stores SHA-256 of the code and of the bearer token. The plaintext is returned once and is
    not written to the audit log. A replay, an expired code, and an unknown code share the message
    "Pairing code is not valid." A revoked or expired capability shares "Extension capability is not
    valid." One session may mint five codes per ten minutes. One extension origin may attempt eight
    exchanges per ten minutes. The denied exchange is counted.

91. **An `Authorization: Bearer` header is 403 on every existing route.** The check runs before the
    demo cookie is read and before any mutation, including `POST /api/demo/reset`, so the token
    cannot discard in-memory sessions. The token is not looked up on those routes and is not copied
    into the error. `POST /api/purchase-impact` accepts the cookie or a bearer token, and a bearer
    token does not fall through to the cookie. `POST /api/extension/pair/start` rejects a bearer so
    the extension cannot mint codes for itself.

92. **Host permissions are the demo origin and the local Next server.** The manifest allows
    `https://liquidity-ten-eosin.vercel.app/*`, `http://127.0.0.1:3000/*`, and
    `http://localhost:3000/*`. It does not request `<all_urls>`. `activeTab` and `scripting` run
    after a click. `storage` holds the backend choice in `chrome.storage.local` and the capability,
    reviewed draft, and click selection in `chrome.storage.session`. The local choice is not a
    secret.

93. **Purchase impact stays 501 until a later phase wires the evaluator.** The handler validates
    `PurchaseImpactRequest` and then returns `NOT_IMPLEMENTED`. It does not call
    `evaluateScenarioImpact` even if that export is present, because a mismatched call could be
    shown as a forecast. The popup renders dollars only when the body matches
    `purchaseImpactResultSchema`. Anything else, including 501, is an error sentence. The sentence
    says no preview was invented.

94. **Two extension indexes do not lead with the demo session.** `by_code_hash` and `by_token_hash`
    look up a secret the caller presents before the session id is known.
    `extensionRateHits.sessionId` is a hash bucket for the extension origin, not a demo session.
    Other mutable rows still lead with `sessionId`. Pairing and disconnect append audit events and
    do not bump `snapshotVersion`.

95. **The unpacked extension id comes from the manifest public key.** The id is
    `dbiapegagmglnolinhecelcjklpobnkj`. The private key is not in the repository. Rotating the key
    changes the id and the `LIQUIDITY_EXTENSION_ORIGINS` entry. The public key is not a credential.

96. **The extension origin allowlist fails closed.** Empty `LIQUIDITY_EXTENSION_ORIGINS` denies
    every origin. An entry containing `*` is dropped. An entry must be `chrome-extension://` plus 32
    characters from `a` to `p`. CORS echoes that origin only, with `Vary: Origin`, and never `*`.
    The Convex `completeExtensionPairing` mutation checks the same origin shape and does not read
    the env allowlist. A caller who already has the pairing code and can invoke that public mutation
    directly can redeem it. The Next route is the allowlist boundary for this app. This change does
    not run `npx convex deploy`. On a deployment that does not export the new functions, pairing
    fails rather than pretending the code was accepted.

97. **Click-to-select does not analyze, and reopening the popup does not either.** The injected
    listener calls `preventDefault` so the click does not activate a buy button. It writes the
    outcome to `chrome.storage.session` and does not write HTML into the page. The popup restores
    that review with `pendingAnalyze` false and `result` null. Analyze runs only from the button.
    Two failed or 501 impact calls do not append a transaction, a work item, or a balance change.

98. **The extractor does not convert currency and does not guess between close prices.** A non-USD
    amount, or USD mixed with another currency, produces no draft. Two different USD amounts whose
    scores are within 20, and that are not a clear total, produce no draft. The person clicks one
    price or types one. The contract rejects more than `25000000` cents.

99. **Stylesheet-only hiding is not detected.** A price is skipped when the element or an ancestor
    has the `hidden` attribute, `aria-hidden="true"`, or an inline `display: none` or
    `visibility: hidden`. A class such as `sr-only` is not computed. Form controls are skipped
    entirely. Their `.value` is not read, so a promo field, a card number, a CVV, or a password
    cannot become the amount or the title. The person still reviews the amount before Analyze.

100.  **Extension tests run inside `pnpm test`.** They use jsdom and the in-memory gateway. They are
      not a live Chrome pass and not a provider pass. `pnpm ext:build` writes `extension/dist` and
      does not run `next build`. The root `tsconfig.json` excludes `extension/` so the Next program
      does not compile the popup. `pnpm typecheck` also runs `tsc -p extension`.

101.  **The extension's scenario date is the UTC calendar day.** `intendedPurchaseOn` is
      `Date.toISOString().slice(0, 10)`. It is not the laptop's local zone. The field stays a
      `YYYY-MM-DD` scenario date.

## Scenario preview (X1a)

102. **The experience addendum is stored verbatim.** `docs/ADDENDUM_EXPERIENCE_EXTENSION.md` is the
     owner's second addendum, prettier-ignored like the plan. `docs/experience-gap-map.md` is the
     preflight against this repo, not against the spec's hoped-for file names. Explainability and
     activity replay remain other agents. This scenario-preview work does not add `reasonCode`,
     `components/demo/explain`, `components/demo/activity`, or `app/api/activity`. The extension
     folder and the 501 purchase-impact route are the extension phase (decisions 88–101) and are
     left as that phase wrote them.

103. **`evaluateScenarioImpact` is the shared dry-run, exported from `@/lib/finance`.** It wraps
     `optimizeFunding`, `projectDailyBalances`, and `evaluateFeasibility`. It does not mutate its
     arguments, read the clock, or write a plan. Plan `createdAt` is `{asOfDate}T00:00:00.000Z`. The
     same inputs return the same JSON. `scenarioHash` covers the inputs and the two forecast hashes.
     HTTP request ids are outside it. The wire types live in `lib/contracts/scenarioPreview.ts`.
     `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1` because no stored document changed. The precise
     rules are `docs/scenario-evaluator.md`.

104. **A 7- or 30-day chart slices a 60-day engine run.** `HorizonDays` stays `60 | 180`. Adding `7`
     and `30` to that enum would be a stored-horizon change. `previewHorizonDays` only filters
     returned rows. The inclusive slice of 30 days is 31 rows.

105. **A credit-card purchase is not added to an issued statement, and it is not also a debit.**
     Cash does not leave on the purchase date. The new repayment is one later
     `credit_card_statement` obligation. When the close is already behind the purchase, or a
     statement obligation already exists, the payable date is the card's `dueDate` plus 30 calendar
     days, verification `estimated`, assumption `estimated-card-cycle-30-days`. A missing due date
     does not get an invented one. A purchase on or before a known close, with no issued statement,
     uses that statement's due date. Debit spend is one checking outflow on the purchase date (a
     future `expense` transaction, or an as-of obligation because an as-of transaction is already
     inside the opening balance). It does not change the card.

106. **Known available credit is a field, not a guess.** Use `availableCreditCents` when present. If
     it is absent and both limit and current balance exist, available credit is limit minus current
     balance. Otherwise capacity is `unknown`, affordability is `insufficient_data`, and no limit is
     invented. A purchase above known available credit is not applied, and the lanes match the
     no-purchase preview. `borrowing_apr` changes only an account that already has an APR. No
     hypothetical facility is created. `0.25` remains the recorded demo stress, not a lab slider
     value.

107. **`POST /api/scenario-preview` is read-only and session scoped.** It requires the demo cookie,
     checks `expectedSnapshotVersion`, echoes `clientNonce`, and does not call `storePlan` or
     `injectScenario`. Recorded scenario events are applied before the evaluator, so a lab delay
     stacks on a delay the session already stored. On a fresh Alex session, eight days still matches
     the delayed oracle. `alex_lab` clamps the checking floor to $500–$3,000 and an expense or
     purchase to $6,000 and reports the clamp. Stale versions are `409`. Invalid dates and negative
     amounts are `400`. Thirty previews per session per 10 seconds is `429`.

108. **The optimized lane is omitted when the hypothetical plan is infeasible.** A conditional plan
     is still returned and has to be described as conditional. There is no repaired lane without a
     feasible plan. Baseline for an untouched Alex snapshot is the canonical `optimizeFunding`
     forecast, including the $1,519 savings transfer. The $3,709 figure is that same engine after an
     eight-day payroll move. Neither number is a constant in the evaluator.

109. **Chart account switching reads server fields only.** `selectForecastAccount` chooses
     `checkingClosingCents` or `savingsClosingCents` and the matching floor. It does not project.
     `shouldApplyPreviewResponse` discards a response whose nonce or snapshot version is stale. Both
     helpers are presentation. They do not import the engine into a second money type.

110. **A purchase change carries `PurchaseDraft`, and `toPurchaseImpactResult` fills
     `PurchaseImpactResult`.** The change is
     `{ type: "purchase", purchase: PurchaseDraft, paymentMethod?, cardAccountId? }`.
     `paymentMethod: "checking"` is the debit path. `credit_card` is the card path. An omitted
     method does not move cash and sets affordability `insufficient_data` with rejection
     `payment_method_required`. Draft fields that are not money (amount kind, tax and shipping,
     confidence) become assumptions or warning codes. They do not change the cents.
     `toPurchaseImpactResult(impact, requestId)` echoes the draft, copies the evaluator's cents, and
     parses `purchaseImpactResultSchema`. Forecast rows above 120 are dropped from that payload with
     warning `forecast_truncated`. `requestId` is not hashed. The function does not write and does
     not read the clock. `POST /api/purchase-impact` stays `501` (decision 93) until a later phase
     calls these two functions. This change does not edit `extension/` or `app/api/purchase-impact`.

111. **The scenario lab is a draft and the timeline plots preview rows only.** Controls live in
     `components/demo/scenario-lab`. The chart lives in `components/demo/timeline`. Both mount from
     Autopilot and Capital Studio on the live session. The fixture fallback does not call
     `POST /api/scenario-preview`. The panel starts collapsed, so the nine presenter steps and the
     stress-test menu are unchanged. Opening it requests a preview. Until that response arrives,
     Autopilot keeps `CashForecast`. The three-lane chart then replaces that cell. Pixel positions
     are layout. A payroll delay changes `scenario-funding` (`hypotheticalRaisedCents`) and leaves
     the stored recommendation on `funding-total`. Reset requests the untouched snapshot again.
     Activity and Ask do not mount the lab. There is no save control and no purchase slider. The
     purchase change carries `PurchaseDraft` for the extension agent.

## Explainable strategies and activity replay (X3)

112. **Strategy reason codes are additive, and the plan schema version stays.** `StrategyComparison`
     and `StrategyCandidateEvaluation` live in `lib/contracts/explainability.ts`. `reasonCodes` is
     the set `blocked_by_policy`, `insufficient_liquidity`, `settlement_too_late`,
     `unapproved_credit`, `unfavorable_cost`, `portfolio_risk`, `insufficient_data`. `FundingPlan`
     is not given a new required field, so `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`.
     `createPlanResponseSchema.comparison` is optional. Existing clients that ignore it still parse.
     The comparison is not written onto the Convex plan row. The liquidation analysis may include
     the same object. A comparison that puts `US_EQUITY:NVDA` on an eligible row fails the schema.

113. **Reason codes come from checks the engine already ran.** `compareStrategyCandidates` calls
     `evaluateFeasibility`, which calls `validateSaleLegs` when the snapshot has asset policies.
     Liquidation rows map hard violations and soft `POLICY_AVOID_SELLING` warnings. `portfolio_risk`
     also copies engine risk flags. `unfavorable_cost` is added only when the candidate is feasible
     and its `estimatedCostCents` is strictly greater than the recommended server total.
     `portfolio_risk` and `unfavorable_cost` do not by themselves reject a candidate.
     `settlement_too_late` is kept only when the candidate is already infeasible. A feasible plan
     drops that code so a passing candidate is not labeled late. `US_EQUITY:NVDA` is forced to
     `blocked_by_policy` and is never eligible, including when a caller adds a holding the Jordan
     seed does not have. Cost lines are copied from the server breakdown when they sum to
     `estimatedCostCents`. Otherwise the line is `{ modeled_cash_cost: estimatedCostCents }`. A null
     total has an empty breakdown. The screen does not recompute the total.

114. **The eligible list is a window on the existing order, not a new optimizer.** Eligible
     candidates stay in `optimizeFunding` order, chosen plan first, capped at five.
     `omittedFeasibleCount` records the feasible rows the cap hid. Those rows are not dumped into
     `rejected`. Alex's $1,519 and $3,709 identities, Ishayu's $1,873.97 chosen cost, and the HELOC
     exclusion are unchanged because `optimizeFunding` is unchanged. When every candidate fails,
     `headline` is exactly `No feasible strategy under these constraints` and `recommendedId` is
     null. The preference note states the current tradeoff. It does not claim a universal optimum
     while risk weights are undefined.

115. **The activity feed reads stored rows and keeps their event names.** `GET /api/activity` pages
     `listActivitySources`, a read-only Convex query over `auditEvents`, `providerRuns`, slim work
     items, and slim plan headers. `eventType` stays the stored name (`scenario_injected`,
     `plans_invalidated`, `plan_stored`, `work_transition`, `work_transition_denied`,
     `provider_run_started`, `provider_run_finished`, and the other names already written). Titles
     are labels. "CREAO run completed" is used only when the stored run status is `completed`.
     "Nessie transfer confirmed" is used only when the provider is Nessie, the operation contains
     `transfer`, and the status is `completed`. A pending start stays pending. A failed finish stays
     failed. Delta keys that look like text, email, prompt, secret, token, result, or body are
     dropped, and string values that look like an email or a secret are dropped. `result.text` is
     not stored and is not returned. An unknown cursor is `400 INVALID_INPUT`. The default page is
     40 and the maximum is 100. Events are oldest first, with audit id as the tie break. An
     `Authorization: Bearer` header is `403` before the cookie is read, using
     `rejectScopedExtensionBearer` the same way the other non-purchase routes do (decision 91).

116. **Replay is a client-side prefix of a page that was already fetched.**
     `components/demo/activity/replay.ts` advances a local index. Play, pause, and restart do not
     call the network. Live mode polls `GET /api/activity` every 8 seconds and stops polling while
     replay is on. `prefers-reduced-motion` snaps to the last recorded event. The activity query
     does not write, so opening the feed cannot create the events it displays. The site stays three
     pages. Presenter mode stays the nine steps in `components/demo/presenter/script.ts`. The
     explanation and replay panels sit under the existing Autopilot, Capital Studio, and Activity
     sections. The scenario lab and timeline from decision 111 stay mounted there as well. Neither
     addition is a presenter click.

117. **Claude may rephrase facts and may not replace the figures.** The strategy panel's rephrase
     button calls the existing assistant route with the deterministic facts and an instruction not
     to add a dollar amount, a tax, a ranking, or a reason that is not already in those facts.
     `MoneyFigure` values stay the server cents. The button is absent when there is no funding plan
     id. It is not part of activity replay. A stale plan approval still records
     `work_transition_denied` with `reasonCode` `STALE_VERSION` and `allowed: false`. The stored
     actor is the user who sent the approve. The feed title is "Gateway denied a stale plan" and the
     tone is `denied`. An explicit reject records `work_transition` with command `reject`. Reading
     the feed does not append another audit row.

118. **Purchase impact calls the evaluator and does not write.** `POST /api/purchase-impact`
     replaces the `501` from decision 93. It accepts the demo cookie or a purchase-impact bearer
     token. A bearer token does not fall through to the cookie. The bearer workspace read is
     `readPurchaseImpactWorkspace`: the capability is checked again, and the response does not
     include the demo session secret. The handler then calls `evaluateScenarioImpact` and
     `toPurchaseImpactResult` on a 60-day horizon. `checking` is the debit path. `credit_card` is
     the card path. An omitted method is still `insufficient_data` with `payment_method_required`.
     Thirty previews per session per 10 seconds is `429`, counted in memory, separate from the lab
     preview window. The route does not call `storePlan`, `injectScenario`, or a provider. A
     provider that is `not_configured` stays that way; the forecast is the stored snapshot. The
     popup shows the verdict, the lowest protected cash before and after, a timeline of those server
     points, the reasons, and the sentence "Hypothetical preview — no money moved or purchase
     placed." `GET /api/activity` is already on main from PR #17. This change does not edit it. An
     extension bearer stays `403` on that route (decision 115). Decision 121 replaces the
     lowest-protected-cash reading of safe to spend. The timeline of protected cash remains.

119. **Funding sales stay gross. The sale comparison stays net of illustrative tax.** `fillSales` in
     `lib/finance/schedule.ts` sizes a lot with `quantityForProceeds` against gross proceeds and
     subtracts those proceeds from the remaining cash gap. Illustrative federal tax is a
     `capital_gains_tax` cost line inside `estimatedCostCents`. It is not subtracted from the gap.
     Sizing the funding plan to after-tax proceeds would change Jordan's published costs, including
     the chosen plan's $1,873.97. This change does not alter `optimizeFunding`. Alex's $1,519 and
     $3,709 identities do not sell. `rankLiquidationCandidates` already grows quantity until
     after-tax net covers the need when tax is known, and that search stays separate from the
     funding plan. `POST /api/portfolio` reports `optimizerFundsNetOfTax: false` and
     `saleComparisonFundsNetOfTax: true`. The UI says the funding option credits gross proceeds and
     that tax is already inside the modeled cash cost.

120. **Portfolio breakdown and illustrative tax are an additive surface.**
     `lib/finance/portfolioTax.ts` summarizes a sale and builds the investable book. It does not add
     a field to `FundingPlan`, `StrategyComparison`, or `CONTRACT_SCHEMA_VERSION` (`2026-10-24.1`).
     `POST /api/portfolio` recomputes with the studio knobs and does not store a plan.
     `POST /api/liquidation` attaches `taxSummary` on each candidate. The strategy explanation
     renders `TaxSummary` under a cost line only when that server summary's tax equals the line. The
     FAQ and `/how-built` read `longTermCapitalGainsRate`, `shortTermCapitalGainsRate`, and
     `longTermHoldingDays` from `DEFAULT_COST_ASSUMPTIONS` at render. Losses offset gains only
     inside one holding-period bucket. A net loss is not a refund. The copy says the estimate
     ignores state tax, wash sales, and the person's bracket. Property equity stays out of the
     allocation. A `public_market_data` observation is the only live Alpaca value label. Sale marks
     remain the scenario seed.

121. **Safe to spend on a purchase preview is the protected-lane search, and a page review stays on
     that tab.** A live Chrome pass of main `5021874` labeled the lowest protected forecast balance
     as safe to spend. `ScenarioImpact.safeToSpend` and `PurchaseImpactResult.safeToSpend` are
     `{ beforeCents, afterCents }` from `assessSafeToSpend` on the baseline input and the draft
     input. Null means checking is not verified. The amounts are not forecast balances and they are
     not part of `scenarioHash`. `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. The search does not
     return a negative. `toPurchaseImpactResult` sets `afterCents` to `beforeCents - amountCents`
     only for an applied checking debit whose search result is `0` and whose amount is greater than
     the before figure. That negative is the excess, not a cash balance. A card preview does not use
     it. Unknown available credit stays `card_available_credit_unknown`. The popup maps reason codes
     to sentences and formats cent amounts as dollars. The engine strings stay as they are. A review
     is stored by tab id and page URL. The origin is the active tab even when extraction finds no
     price. Select a price closes the popup, highlights price-like elements, and stores the pick in
     `chrome.storage.session`. The extractor prefers one structured price already on the page and
     does not fetch a product URL, read a form value, or submit a checkout. An unpacked extension
     built before this field will reject the new body until it is rebuilt.

122. **Jordan's Capital Studio screen is a read-only view on the existing optimizer.**
     `POST /api/capital-studio` calls `optimizeFunding` on the committed Jordan seed. It does not
     accept balances or a persona id, and it does not store a plan. `marketShockPct: -25` is
     `stressMarketDrop: 0.25`. A protected symbol becomes a `never_sell` policy for that call only.
     Costs on the screen are `estimatedCostCents`. A plan with status `infeasible`, a null cost, or
     actions that do not cover the purchase is not labeled funded. The screen lives in
     `components/capital-studio`. `/demo?studio=jordan` mounts it on its own. The capital section of
     `/demo` mounts the same screen and still toggles the existing 25% control. Alex's routes and
     the finance engine's formulas are unchanged. The layout shows the question, the snapshot, the
     goal, three funded strategies, and the composition diagram. Rankings, lots, borrowing,
     property, and provenance open on top of that screen.

123. **The extension calls `https://liquidity-app.biz` and keeps the Vercel origin as a fallback.**
     `extension/manifest.json` allows `https://liquidity-app.biz/*` and
     `https://www.liquidity-app.biz/*`, and still allows `https://liquidity-ten-eosin.vercel.app/*`,
     `http://127.0.0.1:3000/*`, and `http://localhost:3000/*`. `www` redirects to the apex, so both
     hosts are permitted. Calls use the apex. A production choice probes that origin and, if it does
     not answer, calls the Vercel origin. A network failure on a production request retries the
     Vercel origin once. An HTTP error does not, because the host answered. Localhost never falls
     back. The popup says when the earlier address is in use. No secret is added. The root README,
     `docs/DEPLOY.md`, and `components/demo/README.md` name `https://liquidity-app.biz` as the
     public demo, including `/demo`. `www` redirects there. Those docs keep the Vercel host as the
     fallback address. This change does not edit `app/api` or `lib/finance`, and it does not deploy.

124. **Jeronimo is the default `/demo` screen, and a plan headline follows status.** `?persona=alex`
     and `?presenter=1` keep Alex's studio. `?persona=jordan` and `?studio=jordan` both mount the
     merged Capital Studio through `app/demo/CapitalStudioMount.tsx`. `?present=1` starts Jeronimo
     presentation mode and walks stages with the arrow keys. It does not hard-code an engine result.
     `autopilotHeading` prefers the first `explanationFacts` entry when that sentence is already an
     engine headline. Otherwise it derives the sentence from `plan.status`. An infeasible plan uses
     "No feasible funding strategy found under your current constraints." The word funded is
     reserved for an executed plan. Distinct cash candidates keep distinct titles. A null modeled
     cost reads "Not computed". The safe-to-spend badge appears only when that amount is null. The
     forecast eyebrow uses the model caption. The UI does not import `lib/finance`.

125. **The extension popup answers a purchase as a decision.** The result leads with whether the
     purchase fits, the checkout method, where the money comes from, and when it moves. Evidence is
     collapsed. For a card, checkout is the card: checking does not drop today, and the charge
     becomes a later bill. A sale or other funding step is that later bill, and only when the server
     sends it. The decision does not say safe, funded, or approved unless a strategy comparison
     recommends a plan, a candidate is feasible and not conditional, or a `fundingAnalysis` status
     is `feasible`. `covered` still counts as that feasible case. `needs_approval` does not.
     `not_safely_funded` is shown as "Does not fit". The current `PurchaseImpactResult` still
     parses. Unknown keys are dropped for that parse. A `strategyComparison` that matches the
     existing contract, at the top level or under `analysis`, can supply the recommendation. A
     `fundingAnalysis` object in either place is preferred when it parses. `feasible` may name the
     cash figure. `infeasible` has no recommended candidate. A card candidate keeps checkout on the
     card, and `phase: "later"` flows are where the money comes from. `debug` is not shown. An
     infeasible comparison blocks a positive answer and suppresses a recommendation that says the
     plan is funded. Cents still come from `safeToSpend` and the forecasts. A clicked price is
     copied onto the tab draft before `pendingSelection` is removed, so the next open still shows it
     and labels it "Picked from page". A typed amount replaces that draft. The overlay still does
     not buy, transfer, or sell, and it still does not read login, card, address, CVV, or password
     fields. This change does not edit `app/api` or `lib/finance`.

## Jeronimo motion (Agent F)

126. **Jeronimo motion reads `FundingAnalysis` and animates with `framer-motion`.** Agent F owns
     `components/jeronimo/flow`, `components/jeronimo/analysis`, `components/jeronimo/timeline`,
     `components/jeronimo/twist`, `components/jeronimo/motion`, and `tests/unit/jeronimo`. The shell
     mounts those components. There is no fourth page. The view imports
     `@/lib/contracts/fundingAnalysis` directly, as that module requires. It is not re-exported from
     `@/lib/contracts`. The components do not recompute tax, yield, feasibility, or a balance.
     `needs_approval` is a real plan that still needs a person. It is not drawn as funded or
     approved. An empty `timeline.withPlan` is infeasible and never receives success emphasis. A
     flow from a `holding` with `phase: "checkout"` is not drawn. Animation imports `framer-motion`,
     which is already a dependency. Do not add the `motion` package for `motion/react`. The count
     tween uses `MOTION.countMs`. The diagram does not read `debug`.

127. **Checkout and later are different geometries.** Checkout paths are solid forest curves in the
     upper band and are only the card or debit purchase. Later paths use the lower gutter, copper,
     then a dash, and the label `Later · {date}`. The accessible name for a later path contains "not
     at checkout". A locked node draws a lock, and every path that touches it is omitted.
     `allowsSuccessEmphasis` is true only when `status` is `feasible`, the candidate is feasible,
     its id is `recommendedCandidateId`, and `withPlan` is non-empty.
     `prefers-reduced-motion: reduce` renders the final state. Reveal delays stay under 1.5 seconds.

128. **The Jeronimo shell slots render the motion components from the latest analysis.**
     `CapitalFlowSlot`, `AnalysisSceneSlot`, and `ForecastTimelineSlot` stay idle until
     `fundingAnalysis` is a parsed response. They then mount `CapitalFlowDiagram`,
     `AnalysisSequence`, and `ForecastTimeline`. `previousFundingAnalysis` is the previous applied
     payload, and `TwistTransition` reads that pair on disrupt and reoptimize. A pending request
     keeps the last payload. It does not invent a percent or a plan. Reduced motion still snaps.

129. **Capital Studio keeps the site footer and the funding lines off the title.** The root
     disclaimer sits at the top of `/demo?studio=jordan` because the studio is `position: fixed` and
     the page footer then has no content above it. The studio hides that footer while it is mounted
     and paints an opaque canvas, so the integration names are not on the main view. A one-line
     fictional-demo note stays in the studio footer. The home-equity chip carries the HELOC
     disclosure, and spendable cash is its own chip. The proposal sentence sits on the goal. Each
     funding line is one path measured from the source card's right edge to the goal card's left
     edge. Stroke width is linear in the slice's share of the goal, from 2 to 8 CSS pixels. The draw
     uses the path length, and the finished stroke is continuous.

130. **Protect this investment is a main-screen lock, one symbol at a time.** The buttons call
     `POST /api/capital-studio` with that symbol. The policy is not stored. If the symbol is in the
     mix on screen, the pin clears and the diagram follows the new recommendation. Locking SCN-B
     does that when the symbol is in the recommended mix. On the current seed the unstressed
     recommendation is the securities line, so locking SCN-B leaves that $1,873.97 proposal in place
     and the sale alternative switches to SCN-A at $4,840.00. After the 25% drop, SCN-B is the $0.00
     sale. Locking it then reranks to the $1,873.97 line. If the symbol is not in the mix on screen,
     the pin stays. Reset clears the lock.

131. **The 25% control names the reranked mix and the borrowing room.** The button text stays
     `Simulate 25% market drop` and `Clear 25% drop`. Turning it on sends `marketShockPct: -25` and
     clears the strategy pin, so the diagram follows the new recommendation. The sentence beside the
     button formats that recommendation's `estimatedCostCents` and `capacityBeforeCents` →
     `capacityAfterCents`. On Ishayu that is the $0.00 lot B sale, and borrowing room moves from
     $60,000 to $54,375. A funded borrowing mix stays funded and is marked riskier. The recommended
     card does not say the mix is unchanged when the ranking itself moved.

132. **A shortfall before the earliest settlement is repaired later and still infeasible.** An
     upcoming bill on the as-of date can drop checking under the floor before savings can settle
     (Saturday 2026-10-24 expense, earliest savings credit Tuesday 2026-10-27). Those cents are
     scheduled onto the first settleable date instead of being dropped, which had left checking at
     the post-expense balance for the rest of the horizon. Days before settlement still breach, so
     the plan stays `infeasible` and `estimatedCostCents` stays null. A quiet day that opens under a
     floor records `checking_floor:<date>:closing` even when it has no event. Candidates with the
     same action signature are kept once. Among infeasible plans that both report `uncoveredCents`,
     the smaller hole ranks first. `derivePlanStatus` in `lib/finance/planStatus.ts` is the only
     headline. It does not say funded, safe, or approved unless execution, the protected lane, or a
     person's acceptance is already true. The first `explanationFacts` entry on every optimized plan
     is that headline. Alex $1,519 / $3,709 and Ishayu's $1,873.97 are unchanged by that repair. No
     contract field was added.

133. **An open card cycle keeps its due date.** `cardPayable` used `dueDate + 30` whenever an unpaid
     statement obligation existed, so Jeronimo's 2026-10-26 purchase (close 2026-10-28) was payable
     2026-12-18. A purchase on or before `statementCloseDate` is now payable on that cycle's due
     date, 2026-11-18. The issued statement amount is still not increased. A purchase after the
     close, and Alex's card with no `statementCloseDate`, still use the previous rule. The $1,519
     and $3,709 identities do not move.

134. **Funding analysis is a read-only view of the same draft.** `buildFundingAnalysis` and
     `analyzeFunding` in `lib/finance/fundingAnalysis.ts` rank `optimizeFunding` on the books
     `scenarioOptimizeInputs` already built for `evaluateScenarioImpact`. They do not price a second
     tax and they do not store a plan. `POST /api/analyze` loads the Jeronimo fixture on the server.
     Jeronimo is not a demo session persona, so the route does not require a session cookie. `{}` is
     the fixture. Overrides are `purchaseCents`, `paycheckDate` (written to `expectedOn`, still
     unverified), `paycheckCents`, `checkingFloorCents`, `protectedSymbols` (an empty list drops
     `never_sell`), `marketShockPct`, and `checkout` (`card` or `debit`). `-10`, `-20`, and `-30`
     use the lab haircut. Any other percent scales marks once and does not also set that haircut.
     The response is `requestId`, `headline`, `lifecycle`, and `analysis`. The headline is
     `derivePlanStatus` with context `hypothetical`. `FundingAnalysis` was not given a new field,
     and `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. A card checkout whose later actions sell
     lots is `card_then_fund`. A debit checkout that sells is `liquidate`. Checking and savings only
     is `cash`. A sale plus an approved line would be `hybrid`. No securities line is invented.
     Short-term and long-term tax are filled only when `summarizeFundingPlanSales` reports the same
     tax as `capital_gains_tax` and the two legs sum to it. The default DROP plus ORCH plan
     publishes one combined tax, so those legs stay null. `POST /api/purchase-impact` keeps its
     first candidate summary and may append adapter rows up to 8. The measured Jeronimo cents are in
     `docs/jeronimo-engine.md`. The open-cycle due date moved the large sale from 2026-12-15 to
     2026-11-13 and left the default cost at 5915. A paycheck on 2026-11-27 misses that payment, so
     that stress costs 13115. The engine was not retuned to hold the older date.
     `POST /api/jeronimo/analyze` is the shell. It accepts `purchaseAmountCents`, `paycheckDate`,
     `protectNvda`, `marketShock` (a decimal decline; `0.2` is the 20% lab haircut),
     `reserveFloorCents`, and `checkout`. It echoes the caller's `requestId`. `protectNvda: false`
     drops `never_sell`. The analysis object is the same view.

135. **The Alex autopilot studio and its presenter are retired.** `/demo` stays Jeronimo.
     `/demo?persona=jordan` and `/demo?studio=jordan` stay Capital Studio. `/demo?present=1` still
     walks Jeronimo's stages with the arrow keys. `/demo?persona=alex` and `/demo?presenter=1`
     render that same Jeronimo screen. They do not 404. The Jeronimo header no longer links to Alex
     or a Presentation control. The Capital Studio link remains; decision 137 renames its label. The
     Alex and Jordan seeds and the $1,519 / $3,709 identities stay. The Capital Studio modeled cost
     is retuned in decision 137. `/how-built`, the landing illustration, the extension, pairing, and
     the CREAO recovery routes stay. The screen that painted Autopilot, the presenter rail, and the
     fixture fallback for that shell is gone. Capital Studio still imports the scenario lab and the
     portfolio-guardrail modules, so those files stay. The standalone studio route does not pass
     them today.

136. **Extension pairing stays a code shown on the demo.** The popup says to choose **Connect Chrome
     extension** on the Liquidity demo. That control is `ExtensionConnect`. Jeronimo's footer mounts
     it with `screen="jeronimo"`. Capital Studio's header mounts it with `screen="jordan"` on the
     Jordan alias, and with `screen="ishayu"` when the URL asked for Ishayu. A sandbox can mount it
     with `screen="custom"`. The click posts `{ screen }` to `POST /api/extension/pair/start`. The
     server opens the mapped seed and sets the demo cookie. `alex` and `jordan` use their own seeds.
     Jeronimo has no session seed. The closest seeded session is the card-and-brokerage books:
     checking, savings, a card, and a brokerage, rather than the $40,000 studio. Ishayu's display
     name is not a second seed, so that screen's code is the Capital Studio workspace. The custom
     sandbox has no seed yet, so the code is the card-and-brokerage purchase-preview workspace. The
     popover shows the code, the expiry, and Copy code. The extension still exchanges the code at
     `POST /api/extension/pair/complete`. The site never receives the bearer token. A body with no
     `screen` still requires the demo cookie. The homepage Jeronimo card links to `/demo`. The
     Capital Studio card links to `/demo?studio=jordan`. Neither card says Autopilot. The
     `/how-built` redesign names Ishayu on the Capital Studio route and keeps `?persona=jordan` as
     the alias. It does not link to the retired Alex studio.

137. **Ishayu's tuition seed makes the securities line the cheapest funded plan.** The display name
     is Ishayu. The seed id stays `jordan`. `?persona=ishayu` and `?studio=ishayu` open Capital
     Studio. `?persona=jordan` and `?studio=jordan` are aliases and render the same screen. Checking
     and savings floors equal the balances, so spendable cash above reserves is $0. Savings APY is
     4.3% and is not drawn. Lot A is $70,000 with basis $31,500, acquired 2026-03-02. Lot B is
     $75,000 with basis $57,000, acquired 2026-06-01. BTC and ETH bases are below their marks and
     the lots are short-term. A verified $42,000 stipend is dated 2027-02-20, after the 2026-12-23
     tuition date, so the 60-day gap stays $40,000. No engine branch special-cases this persona.
     `optimizeFunding` chooses the existing line at **$1,873.97** (`187397` cents), which is $40,000
     × 9.5% × 180/365. Selling lot B costs **$2,112.00** of 22% tax on a $9,600 short-term gain. The
     hybrid costs **$1,992.99** ($936.99 interest + $1,056.00 tax). Lot A costs **$4,840.00**. A 25%
     mark haircut makes the lot B sale a loss, tax **$0.00**, and that sale ranks first. Borrowing
     room on the studio quote moves from **$60,000** to **$54,375**. The line still funds at
     $1,873.97 and is marked riskier. Locking SCN-B before the drop leaves the line in place and
     moves the sale alternative to lot A at $4,840.00. Locking SCN-B after the drop returns the
     recommendation to the line, because lot A's stressed tax is $3,520.00. The plan status stays
     `needs_approval`. Nothing in this decision calls the tuition paid or the line safe.
     `costOracle` stays null. No contract field was added. The Jeronimo header link reads Ishayu and
     points at `?persona=ishayu`. `/how-built` names Ishayu on the Capital Studio route. The deleted
     architecture diagram, boundaries, formula card, and sponsor matrix stay deleted.

138. **A Capital Studio card is named from the legs the engine actually proposed.**
     `fundingMixTitle` and `plainHoldingName` live next to `candidateTitle`. `candidateTitle` is
     unchanged and still titles Jeronimo. The studio title is the plain label of a single action, or
     those labels joined when a plan has several. A sale with no checking or savings action is not
     called a cash plan. SCN-A and SCN-B stay the instrument symbols. On screen they are
     `Index fund, lot A (stock)` and `Tech stock, lot B (stock)`. Bitcoin and Ether are
     `Bitcoin (crypto)` and `Ether (crypto)`. The home-equity chip says `not used`. The sentence
     `Not an existing facility—requires application` stays on the details exclusion, not on that
     chip. Cash above reserves replaces the spendable-cash chip and is still $0. The goal and the
     balance chips drop a trailing `.00`. Modeled costs keep their cents, including $1,873.97 and
     $0.00. A diagram with one source adds the line's rate and borrowing room, or the sale's
     illustrative tax. Those figures are the existing quote and the plan's tax. No cost, room, or
     ranking changed. The securities line remains the unstressed top pick.

139. **Try your own situation is a third mode of `/demo`, not a fourth page.** `?studio=custom` and
     `?persona=judge` mount the sandbox. The switch lists Jeronimo, Ishayu, and Your situation.
     Ishayu opens Capital Studio at `?persona=ishayu`. `compileSituation` in `lib/custom/compile.ts`
     builds an `OptimizeInput` from the form, and `optimizeFunding` ranks it. No finance formula,
     shared contract, or `CONTRACT_SCHEMA_VERSION` changed. A stock, ETF, or crypto holding becomes
     one lot. Property becomes a property row plus a scenario-only HELOC when its loan-to-value is
     above zero. A securities line is the unprotected stock and ETF value times the edited
     loan-to-value. The engine's 25% collateral covenant and its crypto exclusion still apply.
     `executionEnabled` stays false, so a feasible plan is proposed and is not executed. An
     infeasible plan leaves `estimatedCostCents` null, states the shortfall in dollars, and does not
     say funded, safe, or approved. When the winner records no transfer, the view still lists the
     checking and unverified income that projection already counted. A rejected candidate with the
     same legs, or the same mix and the same modeled cost, is not shown as an alternative.
     `POST /api/custom/analyze` checks the body with Zod, rejects more than 48,000 characters, and
     allows 40 requests per 10 seconds per address. It does not send `Access-Control-Allow-Origin`.
     Presets only replace the inputs. The last situation is stored in the query string and in
     localStorage. The sandbox clock is today's date in America/Los_Angeles, read when the server
     renders `/demo` and when `/api/custom/analyze` runs. Preset due dates are fixed day offsets
     from that clock, so one calendar day always builds the same books. Tests pin the clock. The
     cost card lists each obligation, then any added costs, then the total cost. The diagram names
     the bill and shows that amount, so the two figures are not both called amount due. A leg date
     carries a subtitle for why that day matters, such as a transfer or sale settlement. A 25% drop
     restates the balance sheet with stock, ETF, and crypto marks haircut by the engine's cent
     rounding. The results stay at full opacity and keep bottom padding equal to the stress bar.
     Dollar inputs show a `$` prefix. The header mounts `ExtensionConnect` with `screen="custom"`.

140. **The pairing popover names the screen on display.** Jeronimo, and the `alex` screen, say
     "Jeronimo's sample workspace" and list checking, savings, a card, and a brokerage account.
     Ishayu, and the `jordan` screen, say "Ishayu's sample workspace" and list checking, savings, a
     brokerage account, crypto, and a line of credit. The custom sandbox says "Your sandbox" and
     lists checking, savings, a card, and a brokerage account. Each sentence ends with "Your real
     accounts are never connected." The popover does not contain Alex or Jordan. `personaId` on the
     pair routes stays `alex` or `jordan`. `screen="custom"` still opens the card-and-brokerage
     seed. `?studio=ishayu` and `?persona=ishayu` mount `ExtensionConnect` with `screen="ishayu"`.
     `?studio=jordan` keeps `screen="jordan"`. `?studio=custom` and `?persona=judge` mount it with
     `screen="custom"`. On Jeronimo the card is fixed in the right gutter, off the balance bars. On
     Ishayu and the custom sandbox the card sits in the header under Connect Chrome extension, so
     the page moves down instead of sitting under the card. At 1440×900 it stays off the balance
     bars, the diagram nodes, the strategy cards, the funding line, the snapshot chips, and the
     header persona switch. The expiry reads `Expires in N min.` A failed copy is muted helper text.
     Jeronimo and Ishayu do not mount a floating persona switch. Ishayu's switch sits in the studio
     header beside Details and Reset. The header switch on the custom sandbox stays. Reset to
     defaults clears the saved edit and plans the preset again, including the name Judge and
     checking of $8,500. The landing illustration shows whole dollars, and its caption says it uses
     fictional sample numbers. The tab icon is the text file `app/icon.svg`. See decision 143.

141. **Ishayu's stressed balance chips use the optimizer's sale marks.** `Simulate 25% market drop`
     sends the same `stressMarketDrop: 0.25` the ranking already uses. The Stocks and Crypto chips
     then show the sum of `enumerateFundingSources` lot values for that input, and the note reads
     `after 25% drop`. Clear runs the unstressed input again and restores the seed balances. Those
     notes read `two purchases` and `sample prices`. A lock is not applied to the chip sum, so
     protecting a symbol does not pretend the account disappeared. Checking, savings, and home
     equity stay on their seed figures. The securities-line chip shows available credit at today's
     marks. Under the drop it shows the same borrowing room the banner quotes, `capacityAfterCents`
     from `quoteExistingDraw`, and Clear restores available credit. The banner says that room drops
     from the earlier figure to the stressed one. The persona switch sits in the studio header
     beside Details and Reset. No funding formula changed. Balances stay whole dollars. Costs and
     taxes still show cents.

142. **Ask about this plan explains the model. It does not plan.** `POST /api/plan-chat` takes
     `screen` of `jeronimo`, `ishayu`, or `custom`, a question of at most 500 characters, and at
     most six earlier turns. A user turn in that history is at most 500 characters. An assistant
     turn is at most 1,200 characters, the same cap as an answer, so a long explanation does not
     reject the next question. Security and off-topic checks still run on the new question and on
     user turns in the history. Jeronimo, Ishayu, and the custom sandbox are recomputed on the
     server. The client may send the knobs the screen already uses. It may not send a balance or a
     cost. The model sees that recomputed text in the dollars and names already on screen: whole
     dollars when the screen drops `.00`, cents when the screen keeps them, and plain names such as
     `Index fund, lot A (stock)`. A withheld-code list in the same prompt names `SCN-A`, `SCN-B`,
     and the old merchant name so those strings are not treated as facts. No key, fixture mode, or a
     provider error shows "Assistant unavailable right now" and no template answer. Account numbers,
     credentials, and prompt injection are refused before the model runs. On Jeronimo the drawer is
     available on Reveal, Stress test, and Explain, and the prompt names that stage. Suggestion
     chips stay up until the first question, then collapse. The thread scrolls to the newest
     message. Open, the panel is a right-side drawer over a dimmed backdrop. The closed button sits
     above the footer and does not cover Connect, a footer, or a card. Each demo shows one persona
     switch. `devIndicators` is false so the Next.js badge does not cover the demo.

143. **The tab icon is an SVG, and the homepage names three ways in.** `app/icon.svg` is the
     Liquidity mark: the same chevron as the wordmark, mint on ink. Next emits one
     `<link rel="icon">` for that file. `app/favicon.ico` is not in the app directory, so the
     document does not point at `/favicon.ico`. The homepage eyebrow says Try it. The two cards
     stay. Under them, "Or test your own numbers in the judge sandbox" links to
     `/demo?studio=custom`.

144. **The Jeronimo diagram says what the card figure is, and it draws an unused holding.** The card
     node's published balance is the credit left after the dinner. The caption shows the room before
     that charge and the room left, so the $2,400 checkout is not read as an overdraw of $1,700. A
     holding the plan does not sell and does not lock, such as PEAK at $6,500, is drawn in the
     source lane like the excluded style and labeled Not used. Opening Stress test turns Protect
     NVIDIA off and leaves that edited plan in place. Explain's verdict and the plan-chat grounding
     both name that same plan, on the default book and after the toggle.
