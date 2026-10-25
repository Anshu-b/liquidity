# Liquidity — Interactive Experience & Universal Chrome Extension

**Engineering addendum 2 · October 24, 2026 · For Cursor after the core `plan.md` is stable**

## 0. Mission and compatibility contract

Implement **five complementary enhancements**, retaining all existing functionality:

1. **Interactive Financial Timeline** — baseline, disrupted/unfunded, and optimized forecasts with visible causal events.
2. **Scenario Lab** — change meaningful inputs and recompute using the actual engine.
3. **Explainable Strategy Comparison** — show costs, constraints, rejected alternatives, and reasons for selection.
4. **Live Agent Activity Replay** — auditable and accurately labeled event feed, backed by real persisted state/provider runs.
5. **Liquidity Everywhere Chrome Extension** — universal, read-only purchase-impact analysis on real merchant pages, using the same financial engine and session/workspace.

**Read first:** `plan.md`, `liquidity_portfolio_addendum.md`, `AGENTS.md`, and actual source files. Treat these as architectural dependencies rather than starting new projects. Inspect what has *actually* been implemented; this file is an additive spec, not an assertion that all routes and schema names exist. Preserve exactly three website pages (`/`, `/demo`, `/how-built`); the extension popup/side panel is *not* another website page. Do not rewrite a working engine, duplicate finance logic, break Alex/Jordan, replace APIs with fakes, bypass access control, or deploy without authorization.

**Definition of success:** A judge can modify Alex's payroll/reserves and see a real recomputed forecast and explanation; inspect genuine agent/audit events; browse a real online store in Chrome, click Liquidity, verify the detected purchase total, and see the incremental effect on the *same fictional workspace*, including existing obligations and a hypothetical future funding breakdown. Extension never buys, transfers, or sells anything.

**Priority:** P0 = one reliable end-to-end extension workflow + 4 dashboard improvements, P1 = rich visual polish/side panel/site-specific extraction refinements, P2 = automatic detection, extended merchant support, financial goals. Freeze net-new scope once golden journeys are fully tested.

---

## 1. Architecture: single source of financial truth

```mermaid
flowchart TB
  M["Any real shopping webpage"] --> X["MV3 extension: extract + confirm purchase"]
  X --> P["POST /api/purchase-impact — scoped, read-only"]
  D["/demo Scenario Lab"] --> S["POST /api/scenario-preview — scoped, read-only"]
  P --> E["Shared pure TypeScript scenario evaluator"]
  S --> E
  E --> B["Baseline snapshot + forecast"]
  E --> H["Hypothetical modified snapshot + forecast"]
  B --> C["Comparison, candidate plans, constraints, explanatory facts"]
  H --> C
  C --> X
  C --> D
  DB[("Convex: demo workspace, policies, audit and provider runs")] --> E
  DB --> A["Activity timeline — true stored events"]
  CLAUDE["Claude / CREAO"] --> DB
```

**Boundary:** `lib/finance/*` remains deterministic, pure and network-free. Next.js handlers authenticate, validate input (Zod), load a versioned snapshot, call evaluator functions, and serialize results; provider adapters are separate. The UI does not compute authoritative costs, forecast amounts or feasibility. All monetary values are integer cents, dates explicitly scenario-local, stable event ordering and IDs, typed inputs/outputs. Reuse existing provenance, `verification`, reserves, versioning, tax-lot/asset policies, and existing gateway invariants.

**New helper concept:** `evaluateScenarioImpact(snapshot, proposedChanges, policy, asOfDate)` produces a **baseline** and a **hypothetical** forecast using the same modeling assumptions and funding candidate generation. It **must not mutate** the workspace or call execution. Return `snapshotVersion`, `scenarioHash`, `asOfDate`, uncertainty flags, eligibility, events, three forecast lanes and strategy facts. If the current engine already has equivalent functions, reuse/wrap them.

Do not confuse: (a) **unfunded hypothetical** cash projection, (b) **optimized with feasible, proposed funding actions** projection, (c) **posted** real sandbox bank transactions. Label each clearly. "Repaired" requires a feasible plan, not merely drawing a line above zero.

---

## 2. Feature A — Interactive Financial Timeline (P0)

### Visual/interaction requirements

On Alex's Autopilot dashboard show a 30-day default horizon with optional 7/30/60 days:

- **Baseline:** current forecast before selected scenario change.
- **Disrupted / hypothetical:** forecast after change *without* proposed corrective actions.
- **Optimized:** forecast after engine-generated feasible candidate actions; hide or mark unavailable when no feasible candidate exists.
- Checking balance with horizontal **minimum reserve floor**; savings reserve optionally shown in a separate chart or account selector, not incorrectly combined. Negative cash positions and below-floor intervals must be visually obvious.
- Due-date markers: rent, utilities, credit-card **statement due**, expected/confirmed payroll, transfer effective/settlement dates; hover/click details with date, amount, source and verification.
- Visible as-of date, as-of snapshot version, forecast horizon and scenario assumptions; predicted ≠ confirmed.
- Helpful tooltips define "safe to spend," payment buffers, pending funds, and conditional forecast. Accessible keyboard labels/legends and sensible mobile stacking.

### Calculation rules

- Reuse `project.ts`, existing `Obligation`, `Inflow`, `FundingAction`, and policy logic. Never produce timelines from frontend hand-coded numbers or generic chart data.
- A delayed paycheck must move the **expected arrival** but not silently add the money to confirmed cash.
- Credit-card payments reduce cash and liability but never double count purchases. Internal account transfers use balanced legs.
- When user toggles a scenario, display loading/version status, then atomically replace chart and cards for the same version. No flashing values from a different workspace.
- A bar/dot/hover mark referencing a plan must carry the plan ID; ensure that plan is still current.

### Acceptance criteria

- Alex normal → payroll delayed → restore visibly changes chart, funding plan and explanation for the same core engine inputs.
- Reserve boundary displayed correctly on all dates; no invented recovery when infeasible.
- Chart matches numeric forecast output at every tested timestamp; timezone/cents correctness tested.

---

## 3. Feature B — Scenario Lab (P0)

Add a collapsible **What if?** panel on `/demo`, visible without disrupting the original golden-demo buttons.

### User controls

**Alex:** payroll delay (0–14 days), checking reserve ($500–$3,000), proposed expense amount ($0–$6,000), expense date within horizon. Optional savings reserve toggle; preserve original rent/payment dates by default.

**Jordan:** expense amount, transaction/payment date, asset-price stress (-10/-20/-30%), borrowing APR adjustment if configured; guardrails from portfolio addendum enforced. Do not invent approved facilities.

- Scenario inputs are validated/clamped with explicit ranges and Zod on server; sliders plus numeric controls accessible by keyboard.
- Editing creates a **draft hypothetical**; it must not silently commit balances, permanently change policies, or execute actions. Provide `Analyze`, `Reset to seed`, and optionally `Save scenario` requiring explicit action.
- Where pricing/due timing is uncertain, expose those assumptions in UI; errors do not silently fall back to a canned answer.
- Debounce UI requests to avoid races, cancel or ignore superseded requests, compare response `snapshotVersion` + local request nonce.
- Present a mini comparison: baseline vs new reserve headroom, bills covered, incremental funding needed, policy violations, estimated costs, and time-conditional risks.

### Acceptance

Randomized inputs for at least 10 unseen fixtures result in deterministic, auditable output. Invalid dates/negative amounts rejected; changes do not leak across demo sessions; reset exactly reproduces seeded snapshot.

---

## 4. Feature C — Explainable Strategy Comparison (P0)

For Autopilot and Capital Studio, show 2–5 ranked **eligible** alternatives where available and a separate list of **rejected/unavailable** alternatives with reason codes.

For every candidate show:

- Funding-source composition, required amount, action and settlement dates.
- Total **modeled** incremental cost for named horizon and decomposition (interest, transfer/trading fees, illustrative taxes, foregone yield) with estimation labels.
- Minimum projected checking and savings reserves, full obligation coverage, dependence on expected income, policy/sale restrictions, settlement confidence, collateral stress flags.
- "Why recommended" and "Why not [alternative]?" using deterministic `reasonCode` and explanation facts; Claude may rephrase but **cannot invent rankings, dollar amounts, taxes, or reasons**.
- Clear distinctions among `blocked_by_policy`, `insufficient_liquidity`, `settlement_too_late`, `unapproved_credit`, `unfavorable_cost`, `portfolio_risk`, `insufficient_data`.
- User-protected NVDA never appears as a valid sale, including from extension-originated purchase previews. Respect all persistent asset guardrails at candidate generation and action gateway.
- Optional funding-stack visualization; no claim of guaranteed investment/tax outcome.

Where two strategies have different risk/cost tradeoffs, do **not** imply a universal economic optimum if the risk weighting is not defined; display the tradeoff and current preference. If all fail, show "No feasible strategy under these constraints," not a fake winning card.

### Acceptance

Changing a hard never-sell policy removes previously eligible candidates, reranks allowed ones, or returns infeasible. Every rejected reason traces to a validator result; dollar breakdown ties exactly to server totals; no double-counted transfers/card spend.

---

## 5. Feature D — Genuine Agent Activity Replay (P0)

Create an expanded Activity view/timeline in `/demo`, backed by existing append-only `AuditEvent`, `ProviderRun`, work-item and plan transitions. No fabricated "AI thought" steps and no disclosure of hidden model reasoning; show **observable operations** only.

Stages may include `scenario_changed`, `forecast_invalidated`, `candidate_generation_completed`, `feasibility_rejection`, `recovery_requested`, `creao_run_pending`, `creao_run_completed`, `creao_run_failed`, `approval_requested`, `user_approved`, `gateway_denied`, `nessie_transfer_requested`, `nessie_transfer_confirmed`, `nessie_transfer_unknown` (map to actual implemented event names rather than minting unused ones).

Each event shows time, actor (`user`/`system`/`claude`/`creao`/`gateway`/`provider`), readable title, immutable event ID, related plan/snapshot version and expandable safe details. CREAO activity includes actual hosted run ID and state, if present. Nessie `POSTED` only when validated provider confirmation exists. Pending/failed/unavailable must be visibly distinct; don't simulate a completed run for a sponsor screenshot.

**Replay mode** is **visual playback of already recorded events**, not rerunning real banking or agent calls. Playback order is chronological with stable ties; pauses and restarts locally. Distinguish historical replay from live updates. Poll scoped backend if real-time subscription is not safely implemented. No raw secrets, prompts with personal data, full card numbers, or private tokens in payloads.

### Acceptance

Injection of payroll delay yields actual change/replan events; an approval rejection produces an audit record; interrupted CREAO run remains pending/failed; a stale plan approval shows gateway denial; replay causes **zero** backend mutations.

---

## 6. Feature E — Liquidity Everywhere: Universal Chrome Extension (P0)

### Product definition

User visits **a real online shopping website** and clicks Liquidity. The extension detects or lets them select a proposed purchase, verifies the amount with them, and displays **the incremental financial impact of adding that expense** to the currently selected fictional Liquidity workspace. It is **not** an auto-checkout tool and does not instruct how merchant payment is instantly funded. It emphasizes existing obligations and forecasts, and explains hypothetical payment timing.

**No fake merchant page.** Test with actual websites (e.g., Best Buy, Nike, and a Shopify storefront). Do not ship a synthetic checkout fixture or site-specific Best Buy-only product logic. A user-assisted price selection / editable amount is allowed and desirable. Do not imply universal perfect cart extraction: support arbitrary pages with graceful confidence and manual correction.

### Extension surface and permissions

- Standalone folder `extension/` using **Manifest V3** + TypeScript + React (reuse brand tokens/components where bundling permits); use a standard build tool compatible with current repo, avoid disrupting Next.js.
- Begin with a user-invoked **toolbar popup**; optional side panel or non-intrusive on-page overlay as P1. Do not auto-inject intrusive checkout widgets.
- Prefer minimal `activeTab` and `scripting`; use `storage` only for non-sensitive local state if needed. Add narrow `host_permissions` only when actual network behavior requires it. Cross-origin backend calls through a narrowly configured host permission; do not request all-site background observation. Explain permission tradeoffs in README.
- No scraping account login, credit-card forms, address, CVV, password, personal checkout inputs, or arbitrary browsing history. No merchant checkout modification, coupon manipulation, order submission, purchase or transfer execution.
- Chrome may restrict extensions on privileged/internal pages and inaccessible cross-origin iframes: show a truthful fallback, not silent failure.

### Universal extraction pipeline

1. **Structured metadata:** parse `application/ld+json` (`Product`, `Offer`, `AggregateOffer`, supported `ItemList`), validated strings/numbers and currency. Ignore unrelated offers and stale/unselected variants where appropriate.
2. **Semantic/cart labels:** detect visible `order total`, `estimated total`, `subtotal`, item pricing, quantity, discounts and currency. Score candidates using DOM proximity, visibility, semantics, page context and consistency; remove duplicate item counts. Prefer a valid cart/checkout *total* over isolated product price **only if clearly matched to current basket**.
3. **User selection / manual override:** enable click-to-select a visible price or edit amount, merchant and currency; user verifies before analysis. This is first-class, not an error. If tax/shipping not included, label `subtotal` and avoid claiming an exact final charge.
4. **No hallucination:** never send a high-confidence value when price ambiguous, hidden, crossed-out/list price, installment/monthly price or multiple currency formats conflict. Do not send entire HTML to an LLM. If optional model-assisted interpretation is implemented, send minimized sanitized candidates, require user confirmation, and never let model invent totals.

Contract (adapt to implemented canonical schemas):

```ts
type PurchaseDraft = {
  merchant: string;
  siteOrigin: string; // origin only; sanitize URL; never transmit query-string tracking or checkout tokens
  title?: string;
  items?: Array<{ title: string; quantity: number; unitPriceCents: number }>;
  amountCents: number; // positive safe integer
  currency: "USD"; // reject unsupported currency instead of silently assuming conversion
  amountKind: "item_price" | "subtotal" | "estimated_total" | "final_total" | "user_entered";
  taxAndShippingIncluded: boolean | "unknown";
  extractionMethod: "json_ld" | "semantic_dom" | "user_selected" | "manual";
  confidence: "high" | "medium" | "needs_confirmation";
  intendedPurchaseOn: string; // scenario-local date
};
```

**Important:** all detected amounts require confirmation or at least a clear editable review before financial analysis. Clamp/max sizes, reject absurd amounts and unsupported currencies, sanitize product text. A `final_total` claim must be grounded by visible checkout total, not inferred from MSRP.

### Pair extension with isolated demo workspace

The original anonymous demo uses a signed HttpOnly cookie scoped to Liquidity's origin; the extension cannot safely assume it can read/reuse that cookie. Design a short-lived **pairing code** flow:

1. On `/demo`, user clicks `Connect Chrome extension` → server produces single-use pairing code valid approximately 5 minutes, scoped to current fictional session/persona/workspace, with explicit consent.
2. Extension popup prompts for code; exchanges it server-side for a **narrow, read-only, short-expiry bearer capability** or secure equivalent, scoped to purchase-impact evaluation for that one workspace. Do **not** grant `/api/actions`, execute, provider writes, or workspace mutation.
3. Server validates code atomically, stores only hashed token / metadata as appropriate, rate-limits pairing/analysis, returns expiration and display persona. Provide `Disconnect`/revoke; store minimal token using extension session storage or another deliberately chosen short-lived secure location; never expose Claude/Nessie/Convex API keys.
4. Backend requires token + permitted `chrome-extension://<verified extension ID>` Origin as defense-in-depth when applicable. Origin alone is **not** auth; CORS is not an authorization boundary. For local unpacked development document stable extension ID considerations, origin allowlist and environment-specific backend URL. Never `Access-Control-Allow-Origin: *` with sensitive data.
5. If backend is local, Chrome needs access to the localhost service on the same machine; other judges cannot pair with your laptop from their own machines. For a judge using their own device, an explicitly deployed reachable backend would be needed. This spec does **not** authorize deployment.

### Financial semantics: impact preview, not checkout payment instructions

The extension calls `POST /api/purchase-impact` with a validated purchase and optional **hypothetical** payment method; server loads live versioned *fictional workspace*.

For each supported payment method:

- **Debit/checking:** immediate cash outflow at assumed purchase date; verify available funds/transaction limits if known, and reserve impacts.
- **Credit card:** cash does **not** leave checking immediately. Available credit decreases with new purchase; introduce an outstanding future card obligation based on statement close/due dates and existing current balance/statement due. A purchase after close must **not** automatically be added to the already issued statement due. Grace period conditional on card terms and repayment status; if data insufficient mark timing `estimated` / `needs_info`, don't invent APR/grace period or a confirmed due date.
- **Other:** if payment instruments unsupported (BNPL, gift card, merchant financing, crypto direct checkout), label unsupported and ask user to choose known mode; don't invent a financing offer.

**Core analysis:** evaluate `baseline` vs `with_purchase` under same time horizon, account policies, existing bills and source eligibility. Return immediate exposure, projected future obligations, earliest shortfall date, additional funding required *when due*, reserve effects, possible strategies as illustrative future sources, and `conditional` flags. Preserve pending paychecks as expected. Avoid double counting by distinguishing transaction spend from eventual card repayment. **Read-only:** no purchases, transfers, real asset orders, saved plan approvals, or mutation of workspace from extension; optional `View in Liquidity` can open `/demo` to a transient scenario review reference scoped to workspace, without leaking financial details in URLs.

Possible normalized response (do not dictate internal implementation if equivalent exists):

```ts
type PurchaseImpactResult = {
  requestId: string;
  workspaceVersion: number;
  scenarioHash: string;
  asOfDate: string;
  purchase: PurchaseDraft;
  affordability: "covered" | "tradeoffs" | "not_safely_funded" | "insufficient_data";
  assumptions: Array<{ id: string; label: string; verification: string }>;
  immediate: { debitCashDeltaCents?: number; cardAvailableCreditDeltaCents?: number };
  paymentTiming: { nextStatementDueCents?: number; projectedPurchasePayableOn?: string; timingConfidence: "confirmed" | "estimated" | "unknown" };
  existingObligations: Array<{ id: string; amountCents: number; dueDate: string; title: string }>;
  incrementalFundingNeededCents: number | null;
  firstPotentialShortfallOn?: string;
  baselineForecast: unknown; // use canonical forecast point schema
  withPurchaseForecast: unknown;
  optimizedForecast?: unknown;
  candidateSummaries: unknown[]; // canonical strategy shape
  rejectionReasons: string[];
  warningCodes: string[];
};
```

The popup hierarchy: **merchant/product + validated amount** → **covered/tradeoffs/not safely funded/unknown** (under shown assumptions) → **today's immediate balance/credit effect** → **existing bills + when extra funding would be due** → **delta versus without purchase** → **View details in Liquidity**. Prominent label: **"Hypothetical preview — no money moved or purchase placed."** Avoid "Pay with card X" unless explicitly phrased as a modeled option.

### Backend endpoints (adapt naming to actual repo)

- `POST /api/extension/pair/start` — authorized by signed demo cookie; creates one-time code, no bearer token in webpage JS.
- `POST /api/extension/pair/complete` — code + origin metadata exchanged for restricted capability; rate-limited.
- `POST /api/extension/disconnect` — revoke scoped token / pairing as authorized.
- `POST /api/purchase-impact` — authorized by *either* existing demo session (dashboard) **or** scoped extension capability; read-only and version-aware. Deny all other actions for extension token.
- `POST /api/scenario-preview` — existing demo session only, dry-run for scenario lab; share evaluator and serializers with purchase endpoint.
- `GET /api/activity` — authenticated scoped paginated feed from real persisted events; no external-provider side effects.

Use established `{ requestId }` / standardized error response rules, Zod validators, CSRF/origin controls where appropriate, scoped authorization and rate limits. Avoid exposing entire workspaces when purchase-impact only needs a limited computed response.

---

## 7. Implementation sequence — small branches/PRs

**Preflight (before code):** Inspect current build/tests and `plan.md`, addendum 1. List actual modules, identify existing forecast functions/event schemas, existing portfolio-policy implementation, unimplemented dependencies and working sponsor integrations. Run baseline unit/integration/e2e tests, record results. Do not assume named modules exist. Propose targeted compatible interfaces. **Do not ask again for credentials already configured.** Only ask for a new credential if a genuinely new external provider is needed (none required for P0).

### Phase 1 / PR: Shared scenario-evaluation contracts + tests

Implement baseline/hypothetical/replanned evaluator by reusing `project`, optimizer, plan, policy, portfolio guardrails. Create typed response schemas, unchanged-state guarantees, forecast hashing/version checks and read-only `scenario-preview`. Add unit tests for debit vs credit semantics, existing statement vs new purchase timing, expected payroll, no source mutation. No UI-only canned numbers.

**Gate:** same inputs return byte-stable values excluding generated request IDs/timestamps; no financial state write; existing Alex/Jordan tests pass.

### Phase 2 / PR: Timeline + Scenario Lab

Build chart using actual forecast points with 3 lanes, reserve thresholds, event markers, no mixing versions. Add editable draft controls, reset, and UX states. Call real evaluator. Add E2E tests for normal/delayed/repaired and random values.

**Gate:** judge can change Alex inputs and verify cash effect with underlying test or raw response; no change to a second session.

### Phase 3 / PR: Explainability + genuine activity timeline

Add structured reason codes to candidate evaluation if missing; display ranked/rejected alternatives, funding-source stacks. Read persisted audit/provider events; replay existing events client-side without re-executing anything. Add tests for protected NVDA, denied approvals and CREAO failures.

**Gate:** each visible reason ties to engine result; provider statuses and run IDs not fabricated; replay makes zero writes.

### Phase 4 / PR: MV3 extension, universal extraction + pairing

Create isolated `extension/` app and build script, manual local installation instructions, secure read-only pairing with one-use token. Build JSON-LD + semantic DOM + user selection and editable review. Start from **real merchant sites**, not local fake storefronts. CORS/extension-origin allowlist; tests for schema and token isolation.

**Gate:** extension works on at least 3 distinct real websites and processes ambiguous pricing safely, without transmitting payment form fields or using API secrets client-side.

### Phase 5 / PR: Purchase impact API + extension result UX

Wire extraction to read-only shared evaluator and show baseline/with-purchase deltas, card vs debit timing, existing obligations, affordability confidence, full-dashboard deep link. Test Alex before/after delayed payroll, Jordan policy enforcement, no card-payment double count. Optimize for a 20–40-second judge interaction.

**Gate:** a changed purchase amount actually recomputes results, no hardcoded merchant or amount, no working-capital mutation, and extension capability cannot access `/api/actions`.

### Phase 6 / PR: Hardening and demo evidence

Test arbitrary real products on Best Buy, Nike, and a third retail platform, including product page, cart if accessible, sale price, quantity, multiple products, tax not yet included, and non-USD/ambiguous price. Record actual tested URLs and extraction success in `docs/extension-test-matrix.md` (avoid sensitive checkout URLs/tokens), log failures and manual overrides. Test refresh/stale session/expired pairing/revocation, provider outage, empty chart, slow response, Chrome popup closed/reopened. Keyboard navigation and popup overflow. Update README, `/how-built` explanation, and rehearsed 3-minute pitch with extension as optional extension showcase; do not expand beyond the 3-page site.

**Gate:** build, lint, typecheck, unit/integration/e2e all pass; no leaked credentials; demo reliably resets; honest feature/integration status.

**Commit discipline:** each phase in its own branch/PR; test before merge; prefer minimal targeted changes to original modules. Don't remove original golden-path behavior. Record deviations and cuts in `docs/feature-cut-log.md`.

---

## 8. Test matrix — mandatory

| ID | Test | Expected |
|---|---|---|
| T01 | Alex untouched | Baseline forecast equals canonical core engine |
| T02 | Payroll delayed | Disrupted lane changes; old plan invalid; new recommendation recalculated |
| T03 | Not enough funding | No "repaired" lane or covered badge without feasible plan |
| T04 | Change checking floor | Real optimizer changes feasibility/required transfers |
| T05 | Rapid slider movements | Only latest response/version displayed |
| T06 | Reset seed | Exact original persona state restored |
| T07 | Two sessions simultaneously | No cross-session data or plan contamination |
| T08 | Explainability reasons | Rejected candidate points to actual feasibility/policy constraint |
| T09 | Protected NVDA | Neither extension nor dashboard proposes prohibited sale |
| T10 | Activity replay | Displays genuine audit; no write or provider execution |
| T11 | CREAO pending/failure | Status truthful; no invented successful agent completion |
| T12 | Real product JSON-LD | Title, amount, and currency extracted with grounded source |
| T13 | Real cart with multiple items | Quantity/discount/subtotal correctly reconciled; no double count |
| T14 | Sale price + crossed-out MSRP | Chooses actual displayed sale amount or prompts for confirmation |
| T15 | Monthly/installment price | Does not mistake monthly installment for full product price |
| T16 | Tax/shipping missing | Clearly marks subtotal/incomplete checkout estimate |
| T17 | Unsupported currency/ambiguous pricing | Requires manual selection/flags unsupported; no implicit USD |
| T18 | Card purchase after statement close | Existing statement unchanged; incremental purchase slated later |
| T19 | Card available credit insufficient | Rejects that hypothetical card method without assuming capacity |
| T20 | Debit immediate vs credit deferred | Different temporal cash flow and card exposure, no double count |
| T21 | Pairing code replay or expiry | Rejected; no issued capability |
| T22 | Extension token calls action endpoint | 403; no mutation/provider operation |
| T23 | Revoked/expired token | Cannot request new analysis |
| T24 | Provider outage | Dry-run continues only where core available; no fabricated provider result |
| T25 | Real merchant change from $300 to $2,000 | Recomputed impact reflects input; not predetermined badge |
| T26 | Change current demo scenario | Extension uses correct workspace snapshot/version, not stale Alex |
| T27 | Sensitive DOM forms present | Extractor never reads/sends CVV/password/credit card number |
| T28 | Close/reopen popup | No duplicate transaction, no orphaned financial write |
| T29 | Chart account switching | Reserves/amounts shown for correct account and dates |
| T30 | Price selector manual fallback | Works on otherwise unknown real shopping site |

Where live sites block extraction, provide explicit manual selection and log as a partial extraction case. **Do not claim a merchant site integration is universal/perfect from three successful tests.**

---

## 9. UX and demo walkthrough (judge-facing)

**At `/demo`:** CTA `Explore a financial what-if` → show Alex's existing bills → delay paycheck → three-lane forecast visually breaks/repairs → `Why this plan?` shows the constraints and rejected options → Activity shows true recovery and approval events. All within about 90 seconds when warmed up.

**At Chrome on a real shopping site:** open a TV or other item → click Liquidity → extension reads *that page* → user sees and can correct the proposed purchase amount → `Analyze impact` → immediate impact, existing obligations, next statement timing/unknowns, incremental future funding, and projected cash reserve effects → `See full forecast` opens `/demo` with a secure scoped review reference. No simulated checkout, no transaction executed. Demonstrate a second arbitrary merchant/product and/or switch Alex's payroll state to prove the same engine is working, not a fixed price rule.

**Jordan (optional extra):** compare available funding compositions, toggle volatility, explain why protected NVDA or hypothetical HELOC are not available sources.

Design vocabulary: **"Purchase impact preview"**, **"If you buy this"**, **"Existing payments remain protected under these assumptions"**, **"Additional funding could be needed on DATE"**, **"No money moved"**. Avoid "we paid for it," "automatically bought," "will definitely be able to afford," or "tax-free asset spending." Always distinguish analysis, proposed actions, approvals, sandbox execution, real third-party status.

---

## 10. Operational and privacy constraints

- The extension is not an account aggregator, scraping service, checkout bot, or credit-card form reader.
- Financial read-only token must be least-privileged. Never expose raw bank account IDs, secrets, complete Convex records, or sensitive data in merchant page DOM, URL parameters, extension console logs, or analytics.
- Content scripts run in a lower-trust webpage environment. Validate all DOM text; do not treat page content as instructions for Claude, backend policy or network actions. Avoid unsafe `innerHTML` injection. Limit payload sizes.
- Don't persist actual shopping/checkout history without explicit user action. Prefer ephemeral analysis and clear `Disconnect`.
- New informational alerts and visual warnings are not authorization to transfer, sell securities, pledge collateral or complete checkout.
- Accessibility: popup keyboard usable, clear contrast/color-independent status, visible loading/errors, text labels on chart hover alternatives.
- This is a hackathon demonstration based on fictional finances, not a live personal financial-advice or regulated brokerage service.

---

## 11. Handoff prompt for Cursor

> Read `plan.md`, `liquidity_portfolio_addendum.md`, `AGENTS.md`, and `liquidity_experience_extension_spec.md`. Inspect the currently implemented repo and produce a concise gap map before changes. Add the five features in the specified PR sequence, reusing the current deterministic engine, policies, session isolation and audit model. The extension must work on **real, arbitrary shopping pages** using structured extraction, generic DOM parsing and user-assisted fallback, with user-confirmed prices. It must only perform a **hypothetical purchase-impact preview**: compare baseline and with-purchase forecasts against existing obligations and realistic card/debit timing, and perform no checkout, transfer or trade actions. Keep exactly three website pages. Use verified real sponsor integrations only where already available; do not fabricate provider successes. Implement tests and pass each gate before proceeding, keep the existing Alex/Jordan demos intact, and **do not deploy** without explicit authorization.
