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
    quotes. Crypto cost basis was not specified and is set equal to the mark so the seed does not
    invent a gain or a loss. `eligibleForSpecificIdentification` is false on those lots.

26. **Alex's brokerage is one fictional lot worth $12,000, basis equal to market.** The plan does
    not specify lots. The account is `fundingEligible: false` and the policy has
    `allowSales: false`. Symbol `SCN-FUND` is not a listed ticker. Acquisition dates on lots are
    placeholders, not broker facts. Jordan's stock market values and bases ($70k / $45k and $75k /
    $70k) are the plan's numbers and are oracles. Symbols are `SCN-A` and `SCN-B`.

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
