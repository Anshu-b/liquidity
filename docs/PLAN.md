# Liquidity — Cal Hacks 13.0 Product & Engineering Plan

**Status:** Final revised plan after manager review. **Owner:** solo hacker, developing on macOS primarily in Cursor. **Created:** October 24, 2026 (America/Los_Angeles). **Submission:** Sunday, October 25, 2026, **9:00 a.m. PDT**; organizers request arrival by **8:00 a.m.** **Project repository:** private personal GitHub repository named `liquidity` (create only when the coding agent starts). **Implementation in this document:** planned, **not yet built or deployed**.

**Controlling principles:** This document is the sole implementation specification. Follow the supplied `AGENTS.md` philosophy: a user problem first; two deeply working scenarios rather than many decorative workflows; a genuine end-to-end implementation before polish; visible hard technical work; and truthful, repeatable sponsor evidence. Do not import code from earlier hackathons. The agent must use original code written during this hackathon; third-party libraries and verified official skills are allowed. Do not incorporate the user's original financial exports in the repository, website, telemetry, or Devpost submission. The prototype uses fictional financial personas only.

**Fixed constraints:** Exactly three user-facing pages: `/` (landing), `/demo` (working product), `/how-built` (architecture and integrations). No login required for judging. An optional Auth0 login may save a workspace but cannot block the demo. Local development is the default; cloud deployment is **plan-only** until separately authorized. Never move real money, place real securities orders, originate loans, or claim hypothetical credit offers are approved. A financial decision is computed by deterministic code; language models may interpret, investigate, and explain but cannot authorize, calculate authoritative amounts, or post financial actions.

**Source of challenge requirements:** The organizer's Devpost listing at <https://cal-hacks-13-0.devpost.com/> (accessed October 24, 2026), the organizer-provided Hyphenate workshop/brief, and the sponsor Slack announcements supplied by the owner. Prize details can change; technical qualification must be checked before submitting. **Important unresolved conflict:** Devpost's generic eligibility field says **2–4 team members**, while a **Best Solo Hack** prize is listed. Ask an organizer and preserve written confirmation; do not assume this conflict is resolved. Published judging logistics currently specify **3 minutes pitching + 2 minutes Q&A**, not 5 uninterrupted minutes. Prepare an optional longer walkthrough but rehearse to three minutes.

---

## 1. 60-second pitch

> Most people don't have a single pile of money. They have a checking account, savings, credit-card bills, investments—and sometimes crypto or property. A $3,000 payment can be easy on paper and still trigger an unnecessary stock sale, expensive interest, or a cash shortfall because those accounts aren't coordinated. Budgeting apps show where money went, and automation apps move it according to rules. **Liquidity decides which money to use, when to use it, and when *not* to move it.** It's a financial operating agent for financially active students and early-career professionals juggling irregular income, cards, and investments. It forecasts upcoming obligations, compares safe funding plans, and keeps checking as life changes. When an expected paycheck disappears, Liquidity detects that its old plan no longer works, builds a new one, and requests approval—with every decision auditable. For bigger purchases, it compares cash, tax-aware asset sales, and genuinely available credit, while clearly separating hypothetical borrowing. **It's not another chat over transactions; it's a constrained, explainable engine for your next financial move.**

**Primary customer:** financially active college students and recent graduates, specifically those with internship/early-career income, a credit card, savings and taxable investments, whose income timing and spending needs do not align. This named community provides a credible Anthropic *Claude for Public Benefit* story, **but do not claim validated community impact without interviews or measured evidence**. A secondary persona demonstrates asset-rich homeowners with large funding decisions; it is an extension of the product, not a competing initial go-to-market. An optional small-business framing demonstrates the Hyphenate “cash-management analyst” role while recognizing the challenge prefers office-of-CFO enterprise scenarios.

**Market reference:** Monarch handles tracking and bills, Origin offers proactive AI financial advice, Sequence routes money by rules, Mezzi focuses on investment/tax insights, and CardPointers/Kudos optimize payment-card selection at checkout. Liquidity's testable distinction is **time-aware funding feasibility + cross-asset strategy ranking + permission-bound simulated execution + verified exception recovery**. No claim that competitors lack all such features. Long-term monetization hypothesis: subscription for advanced planning and monitored actions, contingent on user research; never imply validated willingness to pay.

**North-star outcomes:** obligations funded on time, minimum reserves honored, valid actions executed or escalated correctly, and incremental estimated cost versus named baseline. Never invent dollar savings; show calculations with assumptions and distinguish projected from realized results.

---

## 2. System architecture

### 2.1 End-to-end component diagram

```mermaid
flowchart TB
  subgraph Pages[Three user-facing Next.js pages]
    LAND["/ Landing — value proposition + Try demo"]
    DEMO["/demo — Autopilot / Capital Studio / Activity / Ask"]
    HOW["/how-built — architecture + sponsor evidence"]
  end
  subgraph Browser[Client components]
    UI["Design system, account cards, forecast timeline, strategy comparison"]
    ACT["Scenario reset/inject controls, approvals, toasts"]
  end
  subgraph Edge[Next.js route handlers — server only]
    SESSION["Demo session: signed HttpOnly cookie + isolation"]
    BFF["/api/workspace, /api/scenarios, /api/plan, /api/actions"]
    AGENTAPI["/api/assistant, /api/recovery, /api/providers/*"]
    AUTH["Auth0 optional sign-in callback / session"]
  end
  subgraph Domain[Pure TypeScript finance domain — no I/O]
    PROJECT["Day-level cash-flow projector"]
    OPT["Feasible strategy generator + multi-source optimizer"]
    COST["Fees, yield, illustrative tax lots, interest, risk sensitivity"]
    POLICY["Permission gateway + action/state transition validator"]
    VALUE["Asset valuation + availability/encumbrance classification"]
  end
  subgraph Convex[Convex — managed state]
    DB[("Personas, workspaces, accounts, holdings, bills, plans, approvals, provider status")]
    LOG[("Append-only decision/audit events")]
    ACTIONS["Queries, mutations, actions, sync checkpoints"]
  end
  subgraph Sponsors[Real third-party APIs — never impersonated]
    CLAUDE["Anthropic Claude Messages API — explain/intake"]
    CREAO["CREAO hosted Recovery Investigator agent — asynchronous run"]
    NESSIE["Capital One Nessie — actual banking sandbox"]
    CRS["CRS — authorized TEST credit identity, if provisioned"]
    AUTH0["Auth0 — optional authentication"]
  end
  subgraph Evidence[Evidence and build artifacts]
    FIGMA["Figma design file / Slides / required track artifacts"]
    NOTE["Notability process documentation"]
    TESTS["Vitest: >=10 fixtures; Playwright; provider contract smoke tests"]
  end
  LAND --> DEMO
  LAND --> UI
  DEMO --> UI
  HOW --> UI
  UI --> BFF
  ACT --> BFF
  BFF --> SESSION
  BFF --> ACTIONS
  BFF --> PROJECT
  BFF --> OPT
  BFF --> POLICY
  AGENTAPI --> CLAUDE
  AGENTAPI --> CREAO
  AGENTAPI --> NESSIE
  AGENTAPI -. "conditional only" .-> CRS
  AUTH --> AUTH0
  SESSION --> DB
  ACTIONS --> DB
  ACTIONS --> LOG
  PROJECT --> OPT
  COST --> OPT
  VALUE --> OPT
  POLICY --> ACTIONS
  OPT --> POLICY
  AGENTAPI --> ACTIONS
  FIGMA -."design deliverable".-> UI
  NOTE -."process evidence".-> HOW
  TESTS -."validate".-> DOMAIN["Domain and API contracts"]
```

**Separation of concerns:** `@/lib/finance/*` contains pure, deterministic, unit-testable logic and must never call an LLM or network. Next.js handlers authenticate the caller, validate requests with Zod, orchestrate domain functions and real provider adapters, and persist state via Convex. Convex owns persistent demo sessions, versioned plans, event history and approval transitions. External API interactions are server-side. UI uses snapshots returned by the BFF; to avoid exposing anonymous financial state through public Convex queries, the hackathon MVP may refresh after writes plus 5-second polling while a run is active. Do not claim real-time streaming if not implemented. Convex reactivity may be added later only with securely scoped identities.

### 2.2 Concrete repository layout

```text
liquidity/
  AGENTS.md                        # copy supplied guidelines (not personal exports)
  plan.md                          # this document
  README.md                        # local setup, run, limitations, evidence
  .gitignore
  .env.example
  package.json
  tsconfig.json
  next.config.ts
  eslint.config.mjs
  vitest.config.ts
  playwright.config.ts
  app/
    layout.tsx
    globals.css
    page.tsx                     # /
    demo/page.tsx                # /demo
    how-built/page.tsx           # /how-built
    api/
      session/route.ts          # POST/GET demo session
      workspace/route.ts        # GET current isolated workspace
      scenarios/route.ts        # POST reset or inject known events
      plan/route.ts             # POST calculate/recalculate
      actions/route.ts          # POST propose/approve/reject/execute
      assistant/route.ts        # POST scoped Claude explanation / scenario Q&A
      recovery/route.ts         # POST trigger and GET status via query
      providers/status/route.ts # GET verified integration status, no secrets
      auth/login/route.ts       # optional Auth0 redirects when configured
      auth/callback/route.ts    # optional Auth0 callback
      auth/logout/route.ts      # optional Auth0 logout
  components/
    brand/{Logo,Nav,Button,Card,StatusPill}.tsx
    landing/{Hero,WorkflowStory,TrustSection,Footer}.tsx
    demo/{DemoShell,PersonaSwitch,AccountGrid,CashForecast,ObligationsPanel,
          PlanCard,FundingStack,StrategyComparison,ScenarioToolbar,
          ApprovalDrawer,AuditTimeline,AgentPanel,AssetPanel,
          ValuationBadge,IntegrationStatus}.tsx
    how-built/{ArchitectureDiagram,SponsorMatrix,TraceExample}.tsx
  lib/
    contracts/{schemas,errors}.ts
    finance/{money,dates,project,feasibility,strategies,optimizer,
             costs,taxLots,borrow,valuation,explain,baselines}.ts
    auth/{demoSession,scope,auth0}.ts
    agents/{claude,creao,recovery,tools}.ts
    providers/{nessie,crs,marketPrices,fhfa,types}.ts
    demo/{personas,seed,scenarioEvents}.ts
    api/{client,responses}.ts
  convex/
    schema.ts
    personas.ts
    sessions.ts
    workspace.ts
    plans.ts
    actions.ts
    audit.ts
    providers.ts
    auth.config.ts            # only if Auth0/Convex JWT integration is implemented
  data/
    demo/alex.json
    demo/jordan.json
    testing/accounts.json     # at least 10 extra unseen fixture users
    testing/scenarios.json
    cached-prices.json        # only actual provider observations + timestamp OR demo assumed marks
    fhfa-region-series.json  # only actual sourced index observations; otherwise omit
  scripts/
    credentials-check.ts     # validates keys; displays no secret values
    validate-seeds.ts
    reset-demo.ts
    benchmark.ts
    evidence-report.ts
  tests/
    unit/*.test.ts
    integration/*.test.ts
    contracts/*.test.ts
    fixtures/*.test.ts
    e2e/*.spec.ts
  docs/
    sponsor-evidence.md
    demo-script.md
    devpost-draft.md
    credential-verification.md  # results only, never keys
    design-decisions.md
    deployment-runbook.md        # prepare only
    benchmark-results.json
    feature-cut-log.md
```

The site does not expose the API handlers as additional pages. No standalone CSV-upload page. Do not commit any raw real bank/credit-card CSV, bank statement, private identity data, private API response containing a real person's details, or `node_modules`.

### 2.3 Data contracts and domain invariants

**Monetary storage:** integer cents everywhere (`amountCents: number` constrained to safe integers) with currency `"USD"`. Percentages as decimal annual rates (`0.095` = 9.5%); calculate with decimal-safe helpers and explicit rounding at currency boundaries. Never use unrounded JavaScript floating point for committed balance arithmetic. ISO dates `YYYY-MM-DD` in the *scenario's financial calendar*, no implicit browser-local midnight conversion. `asOfDate` fixed to `2026-10-24` for reproducible seeded demos. Distinguish transaction booking/posted date, due date, statement close date, and expected arrival date. Order same-day events deterministically by `eventPriority` and stable ID. Preserve a cash transfer as two matched ledger legs; payments to a credit card reduce both cash and liability but **are not double-counted consumption**.

**Canonical TypeScript types** (implement validators in `lib/contracts/schemas.ts`; table identifiers UUIDs / Convex IDs as applicable):

```ts
type DataOrigin = "scenario" | "manual_demo" | "nessie_sandbox" | "crs_test" | "public_market_data" | "fhfa_index";
type Verification = "confirmed" | "expected" | "estimated" | "stale" | "unavailable";
type AssetKind = "checking" | "savings" | "brokerage" | "stock" | "etf" | "bond" | "crypto" | "property";
type FundingKind = "checking_cash" | "savings_transfer" | "sell_security" | "sell_crypto" | "existing_credit_line" | "existing_heloc" | "hypothetical_heloc" | "hypothetical_sbloc";
type ObligationKind = "rent" | "credit_card_statement" | "utility" | "purchase" | "invoice";
type Actor = "system" | "user" | "claude" | "creao" | "gateway" | "provider";
type WorkState = "NEW" | "PROPOSED" | "NEEDS_INFO" | "APPROVED" | "EXECUTING" | "POSTED" | "REJECTED" | "FAILED" | "CANCELLED";
interface Provenance { origin: DataOrigin; observedAt: string; verification: Verification; providerReference?: string; }
interface Money { amountCents: number; currency: "USD"; }
interface FinancialAccount { id: string; personaId: string; kind: AssetKind | "credit_card" | "line_of_credit" | "mortgage"; name: string; balanceCents?: number; marketValueCents?: number; creditLimitCents?: number; availableCreditCents?: number; outstandingBalanceCents?: number; apr?: number; apy?: number; statementBalanceCents?: number; currentBalanceCents?: number; minimumDueCents?: number; dueDate?: string; statementCloseDate?: string; gracePeriodAssumed?: boolean; institution?: string; providerAccountId?: string; observation: Provenance; includedInForecast: boolean; fundingEligible: boolean; executionEnabled: boolean; }
interface Holding { id: string; accountId: string; assetKind: "stock"|"etf"|"bond"|"crypto"; symbol: string; units: string; unitPriceCents: number; estimatedMarketValueCents: number; lots: TaxLot[]; collateralPledged: boolean; observation: Provenance; }
interface TaxLot { id: string; acquiredOn: string; quantity: string; remainingCostBasisCents: number; eligibleForSpecificIdentification: boolean; }
interface Property { id: string; locationRegion: string; boughtOn: string; purchasePriceCents: number; outstandingMortgageCents: number; hpiOriginal?: number; hpiLatest?: number; indexSeriesId?: string; estimateDate?: string; estimatedValueCents?: number; valuationMethod: "manual"|"fhfa_ratio"|"scenario_assumption"; observation: Provenance; }
interface Obligation { id: string; type: ObligationKind; title: string; amountCents: number; dueDate: string; status: "upcoming"|"projected"|"paid"; verified: boolean; minimumPaymentCents?: number; accountId?: string; }
interface Inflow { id: string; title: string; amountCents: number; expectedOn: string; receivedOn?: string; verified: boolean; }
interface Policy { checkingFloorCents: number; savingsFloorCents: number; requireApprovalForEveryTransfer: boolean; allowSales: boolean; allowBorrowing: boolean; protectRetirementAccounts: boolean; paymentBufferDays: number; notifyThresholdCents: number; }
interface FundingAction { id: string; kind: FundingKind; sourceId: string; destinationId?: string; amountCents: number; effectiveOn: string; expectedSettlementOn: string; approvalRequired: boolean; facilityId?: string; scenarioOnly: boolean; }
interface FundingPlan { id: string; personaId: string; version: number; asOfDate: string; obligationIds: string[]; actions: FundingAction[]; status: "conditional"|"ready"|"infeasible"|"needs_approval"|"executed"; estimatedCostCents: number|null; costBreakdown: Record<string,number>; riskFlags: string[]; explanationFacts: string[]; assumptionIds: string[]; forecastHash: string; createdAt: string; }
interface AuditEvent { id: string; sessionId: string; timestamp: string; actor: Actor; eventType: string; workItemId?: string; allowed: boolean; reasonCode: string; beforeHash?: string; afterHash?: string; delta?: Record<string,unknown>; evidenceRefs: string[]; providerRunId?: string; }
interface ProviderRun { id: string; provider: "claude"|"creao"|"nessie"|"crs"|"market"|"fhfa"; operation: string; requestId: string; status: "pending"|"completed"|"failed"|"timed_out"; startedAt: string; finishedAt?: string; externalReference?: string; errorCode?: string; }
```

**HTTP/API contracts (all Zod-validated and JSON, dates ISO, money cents):** The coding agent must implement these shapes exactly. All API replies include `requestId`; errors use `{ error: { code: string, message: string, retryable: boolean }, requestId: string }` with HTTP 400 for invalid input, 401 for missing/expired session, 403 for policy denial, 409 for stale version, 429 for rate limit, and 502/503 for real provider failure. Error messages must not include secrets or raw financial documents. The following requests are *application API contracts*, not assertions about a sponsor's own endpoint shapes.

| Endpoint | Request contract | Success contract and side effects |
|---|---|---|
| `POST /api/session` | `{ personaId: "alex" \| "jordan", reset?: boolean }` | `{ sessionId, personaId, snapshotVersion, requestId }`; establishes signed HttpOnly cookie; refuses unknown/test-only persona IDs; reset requires current session and clones fresh seed into new session scope |
| `GET /api/session` | Cookie only | `{ sessionId, personaId, expiresAt, requestId }`; 401 when expired |
| `GET /api/workspace` | Cookie only | `{ persona, accounts, holdings, properties, obligations, inflows, policies, forecast, currentPlan, workItems, auditEvents, snapshotVersion, providerStatuses, requestId }`; all scoped to session |
| `POST /api/scenarios` | `{ event: "payroll_delayed" \| "emergency_expense" \| "reject_transfer" \| "market_drop_25pct", expectedSnapshotVersion: number }` | `{ snapshotVersion, insertedEventId, invalidatedPlanIds, requestId }`; append one event, invalidate old plans; reject incompatible event for selected persona |
| `POST /api/plan` | `{ obligationIds: string[], horizonDays: 60 \| 180, expectedSnapshotVersion: number, override?: { purchaseAmountCents?: number, purchaseDueOn?: string, repaymentMonths?: number, checkingFloorCents?: number, savingsFloorCents?: number } }` | `{ snapshotVersion, plan: FundingPlan, candidates: FundingPlan[], forecast: DailyForecast[], excludedInstruments: { id:string, reason:string }[], requestId }`; no money movement |
| `POST /api/actions` | `{ workItemId: string, action: "approve" \| "reject" \| "execute" \| "cancel", expectedSnapshotVersion: number, idempotencyKey: string, reason?: string }` | `{ workItemId, state: WorkState, auditEventId, providerRunId?: string, requestId }`; actor derives from trusted session/backend role **not request body**; `execute` accepted only by server gateway after approval |
| `POST /api/assistant` | `{ message: string, planId?: string, expectedSnapshotVersion: number }` | `{ answer: string, evidenceRefs: string[], modelStatus: "completed" \| "unavailable" \| "timed_out", requestId }`; no execution capability |
| `POST /api/recovery` | `{ workItemId: string, expectedSnapshotVersion: number }` | `{ recoveryRunId, providerStatus: "pending" \| "failed", requestId }`; asynchronously triggers actual CREAO call when configured |
| `GET /api/recovery?recoveryRunId=...` | Session cookie plus scoped run ID | `{ recoveryRunId, status, analysis?: string, proposedCandidateId?: string, evidenceRefs: string[], requestId }`; never applies unvalidated agent result |
| `GET /api/providers/status` | Cookie only | `{ providers: { name: string, status: "connected" \| "not_configured" \| "degraded" \| "failed", lastVerifiedAt?: string, purpose: string }[], requestId }`; no secret material |

Define `DailyForecast` as `{ date: string, checkingClosingCents: number, savingsClosingCents: number, protectedClosingCents: number, conditionalClosingCents: number, events: string[], policyBreaches: string[] }`. Every mutating endpoint must perform session ownership verification and ensure `expectedSnapshotVersion` equals the current version in the **same atomic server-side transaction**, except idempotent retrieval of an already-completed action. A rejected write must not partially update balances; it **must** still record a denied audit event where safe. Make all mutations serializable, not client-side read-then-write sequences. `/api/actions` `execute` is reserved for an internal trusted gateway method even if the external route receives that string; browser-origin requests for `execute` must return 403. Never trust caller-supplied account or persona IDs without mapping to session ownership.

**Convex collections and indexes:** `demoSessions` (id, secretHash, personaId, createdAt, expiresAt), `personas` (seed key and ownership), `accounts` (byPersona), `holdings` (byAccount), `properties` (byPersona), `obligations` (byPersonaDueDate), `inflows` (byPersonaDate), `policies` (byPersona), `plans` (byPersonaVersion), `workItems` (byPersonaState), `auditEvents` (bySessionTimestamp and byWorkItem), `providerRuns` (bySessionProvider), `scenarioEvents` (bySession), `snapshotVersions` (bySession). Use normalized rows for mutable entities and create a **snapshot with source-version hashes** before planning. Avoid logging access tokens or sensitive API response bodies.

**Session and access model:** An anonymous demo session is created via `POST /api/session`. The Next.js server generates 256-bit opaque `sessionId` and `sessionSecret`, sets encrypted/signed, `HttpOnly`, `SameSite=Lax`, secure-in-production cookie (`liquidity_demo`), and stores only `SHA-256(sessionSecret)` in Convex with an expiry. `lib/auth/scope.ts` verifies both session secret and ownership on **every** backend read/mutation. Next.js route handlers extract the cookie and call scoped Convex functions. Do not expose unguarded Convex public mutations, accept caller-controlled persona IDs without checking scope, or use a Convex admin credential in a browser. Anonymous sessions expire after 24 hours, demo reset replaces scoped scenario rows with a new canonical seed and increments `snapshotVersion`; rate-limit expensive resets. Auth0 identity, when enabled, is a separate authenticated subject; do not silently merge demo state into an account without opt-in. Auth0 is optional and never a dependency of `Try Demo`.

**No-fabrication rule:** Every field has `origin` and `verification`. A public quotation can be a provider-sourced observation with timestamp; an intentionally authored demo assumption is `scenario`. A cached **actual** provider observation may be displayed with its cache timestamp; do not construct synthetic provider data and label it as API output. If a sponsor credential cannot be validated, its adapter remains **disabled and visibly “not connected.”** The deterministic simulation still works without claiming sponsor usage or qualification.

### 2.4 Finance engine specification

1. **Project daily balances** in `project.ts`: Generate events from `asOfDate` through horizon day 60 (day 180 for Capital Studio loan comparison). Account for confirmed posted balances first; expected inflows as distinct conditional events. Respect transfer posting lag (scenario bank transfer: 1 business day unless real tested sandbox semantics are known). Model payment scheduling with a two-business-day buffer. A statement obligation equals the **statement balance**, not current card balance; current card purchases belong to future cycles.
2. **Run two forecast lanes**: `conditional` includes expected income but flags every dependent decision, while `protected` excludes unconfirmed income until posted. `safeToSpend` is the maximum additional immediate checking spend that preserves all confirmed due-date payments and reserve floors in the **protected** lane, considering only already verified spendable cash and executable existing facilities. Show "insufficient verified data" rather than an impressive but invented number. Forecasts may separately show best-case conditional headroom.
3. **Enumerate funding sources** (`strategies.ts`): checking above floor; savings above floor after settlement; specifically eligible tax lots; explicitly provisioned *existing* credit lines with available capacity, rate, payment terms; scenario crypto sales only when authorized; hypothetical HELOC/SBLOC *as educational alternatives only* and never to meet a due-date feasibility constraint. Property equity is wealth, not current liquidity. The same pledged collateral cannot be counted both for sale and as undiminished borrowing capacity.
4. **Feasibility first:** Reject any strategy that causes a negative available balance, crosses either reserve floor, misses an obligation due date/settlement buffer, exceeds available loan capacity, ignores a required approval, counts unconfirmed income as collected, uses retirement funds, exceeds tax lot inventory, or treats hypothetical financing as available. If all fully funded plans are infeasible, return `infeasible` with smallest uncovered amount and concrete next actions; never mislabel minimum-only payment as full payoff.
5. **Candidate generation:** generate deterministic ranked plans from (i) checking then savings, (ii) savings then checking, (iii) eligible specific-ID asset sales prioritized by estimated incremental tax cost, (iv) existing line draw if approved, (v) 2–3 source hybrids. Limit to 25 enumerated candidates by pruning source combinations; enumerate dollar amounts in integer cents, with constraint-based allocation (no coarse dollar increments that produce false feasibility). For the weekend, do not claim mathematical global optimality over arbitrary portfolios. Return **best among enumerated feasible candidates** and show any excluded instruments and why.
6. **Objective:** minimize estimated incremental *cash cost* over user-specified horizon; include loan interest `principal × rate × days / 365` as illustrative simple daily accrual, fixed/transfer fees, forgone after-tax savings interest (`principal × ((1+apy)^(days/365)-1)` before optional tax adjustment), and *estimated* immediate capital-gains tax using sale proceeds minus allocated lot basis with assumed tax-rate input. Display risk independently as deterministic flags: variable rate, collateral calls, no repayment source, concentrated sales, uncertain deposits, stale marks, home foreclosure exposure. Do not add speculative stock returns to the same certain-cost number. For future tax obligations, label estimated cash-flow timing and distinguish deferring a tax from permanently avoiding it.
7. **Specific-lot sale:** use valid available lots, compute proportional basis for fractional lot sale, reject insufficient quantities, round proceeds and gain carefully; sale availability is subject to market settlement (assume **T+1 for US equity** in the scenario and adjust to next business day; verify other instruments individually). Do not treat cost basis alone as tax owed; users can override rate assumptions. Sale proceeds in the hackathon are *simulated only*, never broker trades.
8. **Borrowing comparison:** for Jordan show cash, sale, existing SBLOC-like facility, and hybrid. A **hypothetical HELOC** row may state illustrative CLTV headroom but must be marked `NOT AVAILABLE / REQUIRES APPLICATION`. A securities-backed facility may be selected only if the profile explicitly includes a fictional **already approved** credit line with available limit and documented APR; calculate stressed collateral headroom after a 25–30% portfolio decline and show warning. Reject plan if exposure breaches configured stress covenant or no credible repayment period is given; let user adjust loan duration.
9. **Property valuation:** if a valid, sourced FHFA region/index series has both purchase-period and latest index, compute `purchasePrice × latestIndex / purchaseIndex`, with estimate date and caution that this is **regional price change, not a property appraisal**. Mortgage equity `estimatedValue - debt`, not same as borrowable cash. If index series is unavailable, use a clearly labeled `scenario_assumption` or entered market value; never label it "FHFA-estimated". Fetch/index update is not on the golden path.
10. **Crypto:** store native quantity as decimal string and fiat mark with source timestamp; stablecoins retain depeg/counterparty caveats. Disposals can be taxable; do not treat crypto as cash equivalent or approved collateral. Manual seeded holdings for MVP; Coinbase API/x402 integration **not in scope**.
11. **Payments:** when the purchase grace period applies and statement will be paid in full, do not pretend an early payment saves card interest; paying near due date can preserve cash yield. Conversely model interest-accruing revolving balances separately. Only notify materially changed recommendations or threatened obligations. Never claim that paying merchants directly with appreciated stocks evades capital-gains tax.
12. **Evaluate:** Baselines `checking_only`, `checking_then_savings`, `fixed_due_date`; compare coverage, any policy violations, estimated dollar cost, and reserve headroom across at least 10 generated fixtures. Don't convert a hypothetical forecast into actual historical savings.

**Deterministic ranking:** primary `fullCoverage=true`, secondary no policy violations (required), tertiary lowest *explicitly modeled cash cost* in cents, tie-break with lowest risk category, smallest number of actions, then stable lexical candidate ID. Explain these priorities in results. Return scenario-specific assumptions, lender availability, and cost horizon with each plan. Plan IDs/idempotency keys derived from session + scenario + version + normalized input hash to prevent duplicate posting.

### 2.5 Agent responsibilities, tools, and permissions

**Claude** (Anthropic Messages API, server-side; configured model ID confirmed by live account access) interprets bounded user questions, summarizes evidence for the proposed plan, and explains tradeoffs in plain language. Permitted tools are **read-only**: `get_financial_snapshot`, `get_due_obligations`, `get_plan_candidates`, `get_plan_audit`, `explain_cost_breakdown`. JSON tools have Zod schemas, maximum 8 calls/request, a 12-second user-visible timeout, and never expose bank identifiers or raw personally identifiable information. Claude may request a fresh deterministic plan calculation, but cannot pass arbitrary amounts to an execution gateway or self-approve.

**CREAO** owns a *substantive* separate role: `Recovery Investigator`, a hosted agent created in the sponsor platform. Trigger it **after a forecast becomes invalid** (delayed payroll / new bill / denied transfer). It receives a minimized incident packet (`workItemId`, before/after plan summaries, infeasibility reasons, approved candidate IDs and allowed actions); it must identify the failure cause, compare proposed alternatives, and return a structured recovery **proposal** with evidence and next question for the user. The backend independently recomputes and validates any selected candidate. CREAO never writes financial state directly. This is a meaningful part of recovery rather than a decorative API call. Save the real agent ID, external run ID and a legitimate shared run URL in Devpost evidence. The sponsor announcement requires an agent created at `agent.creao.ai` doing core work; verify that an agent created using the current v2 API maps to the same sponsor-visible project. CREAO documents a current v2 `POST /v2/runs` returning `202` and `GET /v2/runs/{run_id}`; **older v1 docs use incompatible paths/keys.** Confirm version, API key type, allowed `agent_id`, and result schema through credential smoke tests; implement exactly the verified version, do not infer or fall back silently. Track `pending/running/completed/failed`, poll with exponential intervals capped at 2 seconds and an overall background budget of 45 seconds; persist late results but never freeze the UI waiting. A completed response is used only if the incident `snapshotVersion` still matches the current scenario.

**Permission and execution gateway** (`policy.ts` plus Convex `actions.ts`): work-item transitions:

```text
NEW --propose(system/creao suggestion only)--> PROPOSED
PROPOSED --request_details--> NEEDS_INFO --answer(user)--> PROPOSED
PROPOSED --approve(user)--> APPROVED --execute(gateway)--> EXECUTING
EXECUTING --sandbox_provider_confirmed--> POSTED
EXECUTING --error--> FAILED --replan(system)--> PROPOSED (new plan version)
PROPOSED --reject(user)--> REJECTED --replan(system)--> PROPOSED (new plan version)
PROPOSED --cancel(user)--> CANCELLED
```

Only `user` may approve/reject; `gateway` alone may execute; model agents may propose and explain. Every write is checked **server-side**, with atomic work-item update and appended audit event; denials also logged. Disallow self-approval, stale `snapshotVersion`, duplicate idempotency key, overdraft, reserve violation, disallowed asset, missing approval, unsupported provider action. No destructive deletion of historical actions: reversal is a new event. When Nessie is functioning, run an **actual Nessie sandbox transfer**; store the returned provider reference and reconcile observed balances. If Nessie can't confirm the transfer, leave `FAILED/UNKNOWN` and do not show "payment completed." In-demo simulated journal movements to represent a credit-card payoff must display `SIMULATED` and must not be attributed to Nessie unless verified.

### 2.6 Third-party adapters and credential-gated interface contracts

All adapters implement `healthCheck(): Promise<ProviderHealth>`, `getCapabilities()`, and their narrow typed operations. Capture request ID, response status, expiration, and provider evidence. Use *actual* APIs, never hand-authored successful provider responses, at integration-test time. Real third-party calls may be bypassed in offline seeded mode, but the screen must say **"Offline scenario—provider not used"** and such a run cannot support a sponsor claim.

| Service | Integration contract | Required verification |
|---|---|---|
| **Anthropic** | `POST /v1/messages` through official `@anthropic-ai/sdk` (or equivalent vendor SDK); tool calls return text + structured evidence, no authoritative monetary arithmetic | A harmless real request with a valid enabled model; log request ID and latency, not prompt sensitive data |
| **CREAO** | Hosted agent on `agent.creao.ai`; current docs `GET /v2/me`, `GET /v2/agents/{agent_id}`, `POST /v2/runs`, `GET /v2/runs/{run_id}` | Authenticated identity lookup, agent belongs to project, **completed** real recovery run with structured response; verify share-link mechanism |
| **Nessie** | API documented at `https://prod.nessieisreal.com/docs`; adapter for customer/accounts, account state and transfers; actual sandbox API key and verified base URL | Real authenticated account read and safe controlled transfer between **test** accounts, then read-after-write to reconcile; method/path tested against docs at build time |
| **CRS** | Sandbox eCredit API at `https://api-sandbox.stitchcredit.com/api` (product-specific test endpoint/config from sponsor Postman collection) | Test credentials, test identity/authorized fixture, successful report response. No live consumer pull or real SSN. Extract only score/range/limit fields provider actually returns. If unavailable, skip CRS and record reason. |
| **Convex** | `convex` SDK and TypeScript queries/mutations; datastore for per-session workspaces, plans, audit events | Valid dev deployment, write/read from isolated demo session, privilege-denial integration test |
| **Auth0** | `@auth0/nextjs-auth0`, optional authenticated workspace; secrets strictly server-side; protect non-demo records | Login/callback/logout smoke check if provisioned. Never interrupt anonymous `/demo` |
| **Figma** | Design file and required Figma agent/Slides artifacts, **not** a fake runtime API integration | Owner-provided share URLs, process history, access permissions, category-specific compliance checked against sponsor brief |
| **Notability** | Actual Notability notes used for planning and design reflection; not a production runtime API | Genuine notebook artifact and screenshots/export, subject to submission requirements |
| **Hyphenate, Visa, Microsoft** | Sponsor tracks evaluating the *product*, not mandated SDKs in provided briefs | Clearly demonstrate sponsor-specific rubric; never imply proprietary API use |

**Price and property data:** Market data and FHFA HPI are useful but not sponsor requirements; implement via an adapter if a live source is accessible. For demo price marks, seed *clearly labeled scenario prices*. A cached public price can only be tagged `public_market_data` if originally obtained from a real source with `observedAt`. If price services fail, retain the last actual observation visibly marked stale or use scenario assumptions visibly labeled as such. FHFA publishes historical HPI files; avoid downloading a huge master dataset during the live path.

**Auth0/Convex caveat:** The authentication integration must follow verified compatible Next.js App Router + Convex Auth0 guidance (don't guess that any Auth0 cookie automatically authorizes Convex browser queries). If setup takes too long, keep anonymous demo functional, record Auth0 as cut, and do not claim its prize.

---

## 3. Site structure and demo

### 3.1 Shared visual design system

**Direction:** premium editorial fintech / personal capital terminal: calm, rigorous, distinctly designed rather than generic neobank cards. Inspired by the clarity of Mercury, interaction discipline of Linear, and visual craft of Stripe, but copy none of their branding. The deliberate signature: a **funding-flow visual** showing cash/savings/assets converging into an obligation, with a *thin animated replanning trace* when events change. Avoid giant glowing AI orbs, default SaaS gradients, icon-bombarded card walls, stock-photo hero, and unmodified shadcn UI. Design tokens in `app/globals.css`:

| Token | Value | Use |
|---|---|---|
| `--canvas` | `#F6F7F2` | Warm page background |
| `--ink` | `#112D2A` | Main text/headers |
| `--forest` | `#287B63` | Primary action, positive line |
| `--mint` | `#B7F0CE` | Select highlights, active traces |
| `--copper` | `#CF744B` | Risk and intervention |
| `--surface` | `#FFFFFF` | Financial panels |
| `--line` | `#D8E0D9` | Borders |
| `--muted` | `#697771` | Secondary text |
| `--error` | `#A94442` | Destructive/denied outcomes |

**Typography:** `DM Sans` (or `Manrope` if DM Sans is unavailable) for product UI; `Fraunces` restrained in landing editorial headline only; tabular lining numerals for every amount, date and rate; monospace `IBM Plex Mono` for IDs/traces. Don't use Inter as a generic default. Base body 15–16px, label 12–13px, dashboard section 22–28px, hero 64–88px on desktop. Font-load fallback via `next/font` or locally bundled licensed web assets; do not embed unlicensed fonts. **Spacing:** 4px base, 8/12/16/24/32/48/64px system; desktop max width 1280px; content panels 12–18px radius; 1px borders, very restrained shadows; financial graphs must have visible axes or explanatory labels. **Motion:** 140–240ms opacity/transform easing, 500ms funding-flow transition, skeletons only for actual waiting; obey `prefers-reduced-motion` and avoid animating currency values deceptively. All state encoded in labels and iconography, never color alone. WCAG AA contrast, semantic buttons, focus states, keyboard navigation, mobile viewport layout at 375px, desktop 1440px.

**Figma workflow:** Before implementing polished components, create a Figma file with palette, type scale, a low-fidelity three-page map, landing hero concept, two demo-state frames (before/after failure), Capital Studio, mobile frames. Preserve iterations and shareable file. Verify latest Figma challenge brief—Best Design and Figma Agent categories may require distinct evidence/Slides. A static design plan alone is **not assumed sufficient** for all tracks. Design is approved by owner at a short checkpoint near end of UI phase; until then implement the agreed direction with reversible CSS tokens.

### 3.2 `/` — product landing page

**Above fold:** sticky but restrained header (Liquidity wordmark, `Product`, `How it works`, `How we built it`, `Try demo`); hero on warm canvas: **"The smartest money is the money you don't have to move."** Short subheading: "Liquidity tracks the money available to you, protects tomorrow's obligations, and finds your least-cost way to pay." Primary CTA **Try interactive demo** → `/demo`; secondary **See how it works** anchors. Right-side carefully designed mini graphic: bill due $3k, checking/savings/next paycheck funding stack, action chip **"Wait — no transfer needed today"**. This graphic is explicitly a product illustration, not actual live balances.

**Below fold:** 3-step story (**See all your capital / Plan ahead / Move with permission**); two product use cases (month-to-month autopilot and major purchase funding); visual safety assurances (no real transactions in public demo; approvals and audit trail); factual 'Designed for...' section (internship-income young adults); concise FAQ (not a lender, no tax advice, not a brokerage), then last CTA. Footer links to `/how-built` and disclaimer. Do not show sponsor logos as customer endorsements; reserve sponsor attributions for architecture page.

### 3.3 `/demo` — working product interface

`DemoShell`: sidebar/nav left (desktop) or horizontal/overflow tabs (mobile), top summary showing **Alex Morgan / Ishayu**, **Fictional demo / sandbox**, reset icon, `Scenario A` / `Scenario B` toggles; four **in-page sections** (`Autopilot`, `Capital Studio`, `Activity`, `Ask`), not separate routes. A compact integration indicator shows honest statuses: `Connected to sandbox`, `Scenario-only`, `Unavailable`, `Last observation`. Never display secrets.

**Autopilot — Alex:** account mini cards checking/savings/credit-card current/statement balances; forecast timeline with confirmed/expected inflows visually distinct; upcoming-obligation strip with due dates; funding strategy comparison (selected vs alternatives, cost breakdown, conditional flags, constraints), persistent agent activity, action approval drawer. "Safe to spend" guarded calculation with tooltip explaining protected horizon and exclusions. Provide judge controls as a visible `Stress test` menu: `Delay paycheck`, `Unexpected $1,200 expense`, `Reject transfer`, `Reset profile`. Each event has explicit effect and a repeatable undo via reset.

**Capital Studio — Jordan:** left assets panel (checking/savings/stocks/crypto/property equity), center question `How would you fund $40,000 in 60 days?`, right strategy cards with cost/risk/horizon and a funding-stack visualization; a `Simulate 25% market drop` stress button; manual inputs for amount, horizon, repayment months, and reserve preferences. Show **hypothetical** HELOC versus an **existing simulated approved** securities credit line as distinct rows. Property estimate method and index date visible; stock sales show lot-level gain and illustrative tax assumptions. No suggestion that bank approval or a market quote is live unless verified.

**Activity:** chronological event stream, showing `Detected`, `Proposed`, `Needs approval`, `Approved`, `Sandbox posted` / `Simulation only`, with timestamps, actor, evidence, denied action and reason, cost revision. Show a useful `Proof of work` panel: input scenario hash, forecast version, chosen candidate, baseline comparison, and provider run references.

**Ask Liquidity:** constrained chat alongside current structured state. Three clickable prompts (`Can I still make my card payment?`, `Why not sell stock?`, `What if income arrives eight days late?`). Answers cite **in-app plan evidence IDs** not invented bank data, and show relevant plan/assumption panel; user can request a recalculation but actions go through approval gateway.

**Error states:** API timeout banner with provider name, actual status and `Retry` where safe; preserve last successful **labeled** plan; never replace a failed live call with a fake green `Connected`. If plan no longer valid, show `Plan needs review` and block `Approve/Execute`. If an optional agent is late, display deterministic recovery options while a separate `CREAO investigation pending` chip updates asynchronously. If no feasible funding plan, show shortage and choices; don't falsely indicate completion.

### 3.4 Two fictional demo personas and coherent seed data

**Scenario A: Alex Morgan — golden demo.** Reference date **2026-10-24**. Checking **$1,800** (floor $1,000); savings **$6,000** (floor $2,000, assumed 3.75% APY); credit-card current **$3,400**, **statement $3,000 due November 5**, minimum **$65**, assumed grace period active, APR **24.99% only relevant when interest actually accrues**; brokerage **$12,000** in entirely fictional lots and disabled for routine funding. Obligations: rent **$1,425 Nov 2**, utilities **$84 Nov 4**, card statement **$3,000 Nov 5**. Expected **unconfirmed** payroll **$2,190 Oct 30** and **$2,190 Nov 13**. Required payment buffer two business days (demonstrate *proposal now*, not actual payment posting prior to financial readiness). Alex's synthetic transaction history must be separate from actual uploaded bank CSVs; can use 90 days of synthetic data, with consistent opening balances and transfer/card-payment reconciliation.

**Known arithmetic baseline (before optional fees/interest):** three obligations total **$4,509**. If the Oct 30 paycheck arrives, checking after inflow is **$3,990**; to pay all obligations and preserve the **$1,000 checking floor**, net savings contribution is **$1,519**. If payroll is delayed beyond the card due date, checking remains **$1,800**, and the net savings contribution rises to **$3,709**. With **$6,000 savings and $2,000 savings reserve**, max savings draw is **$4,000**; the delayed plan remains feasible, with **$2,291** savings and **$1,000** checking at horizon. This is a significant **plan revision and escalation**, **not** fabricated insolvency.

**Timing nuance that must be tested:** Rent is due **Monday Nov 2**, so a policy requiring payment **two business days early** would schedule the rent payment around **Thursday Oct 29**, **before** the Friday Oct 30 paycheck. Even in the normal scenario, checking `$1,800 - $1,425 = $375` would breach the `$1,000` checking floor without an **early minimum $625 savings top-up**, staged soon enough to settle (e.g., initiate Oct 27 for an assumed one-business-day transfer). The remaining needed net contribution under on-time payroll is `$894` after the paycheck, for `$1,519` in total. With delayed payroll, the eventual net contribution becomes `$3,709`, with reserve and transfer settlement verified for **each** scheduled action, not just month-end totals. Utilities Nov 4 and card Nov 5 likewise use the agreed advance payment buffer. Correct event ordering and business-day handling may require a slightly larger earlier top-up; in that case calculate and display the actual schedule, but keep the **total no-fee funding requirement** oracle as above. Expected payroll was always conditional, not guaranteed. Never present a mathematically feasible **end-of-horizon** plan as executable if an intervening date violates reserves or transfer lead times.

**Scenario B: Ishayu — spring tuition.** Fictional international student, as of 2026-10-24. The product name on screen is Ishayu. The seed id stays `jordan`. Checking **$4,000**, checking floor **$4,000**; savings **$8,000** at **4.3%** APY, savings floor **$8,000**; spendable cash above reserves **$0**. Stocks/ETFs **$145,000** in two short-term lots (lot A market **$70k**, basis **$31,500**, acquired **2026-03-02**; lot B market **$75k**, basis **$57,000**, acquired **2026-06-01**). Crypto **$18,000** of short-term scenario marks. A family home is **$900,000** estimated value, mortgage **$500,000**, equity **$400,000**, and is not spendable. Ishayu owes **$40,000** of spring tuition on **2026-12-23**. A confirmed internship stipend of **$42,000** is dated **2027-02-20**, after the bill, so it can repay a loan and cannot pay the bursar. Repayment comparison stays **6 months**. Approved **fictional existing** securities-backed line **$60,000 limit, $60,000 available, 9.5% APR variable**, loan-to-value **50%**. No existing HELOC is approved; show theoretical HELOC *exploration only*. Required output: compare cash + tax-lot sale, eligible existing line, and hybrid; simulate 25% market drop and reassess collateral coverage; do not promise that the credit line is offered by a real lender. All rates, credit terms, and property numbers are invented scenario assumptions labeled in the UI.

**10 additional test-only personas:** Store in `data/testing/accounts.json`; none appears in the persona switcher or final video. At least:

| ID | Financial shape | Mandatory edge case |
|---|---|---|
| T01 | Reliable salary, liquid cash | Waiting until due date avoids unnecessary yield loss |
| T02 | Irregular gig-income student | Missing expected income must not be treated as cleared |
| T03 | Cardholder already carrying revolving debt | Earlier repayment reduces modeled accruing interest |
| T04 | Low checking/high savings | Transfer lag crosses due-date buffer |
| T05 | No savings, no credit capacity | Returns infeasible, no fabricated financing |
| T06 | Investment-rich, high embedded gain | Tax-lot order changes estimated tax impact |
| T07 | Stocks with loss lots | Losses modeled correctly; no false guaranteed tax benefit |
| T08 | Crypto-heavy, 30% drop | Volatile marks and forced risk warning |
| T09 | Property-heavy, no approved credit | Equity is not immediately spendable |
| T10 | Multiple credit lines and upcoming income | No double-count of lines/collateral or expenses |
| T11 (bonus) | Stale prices + unknown balances | Decline definitive recommendation / show uncertainty |
| T12 (bonus) | Concurrent approval attempts | Idempotency prevents duplicate execution |

Each includes **distinct balances, obligations, account types, due dates, payment timing, risk flags and expected assertions**; use deterministic fixtures, no unseeded randomness in CI. At least 10 must be automatically run end-to-end through the pure decision engine. One hidden fixture should deliberately contain an invalid transaction sign or duplicate payment to verify ingestion rejection.

### 3.5 Golden demo: exact 90–120-second path (A first)

1. **0:00–0:12 — The moment first.** Open `/demo` with Alex and highlight a previously prepared **conditional plan** covering the Nov 5 card payment. Click `Delay paycheck by 8 days`. A before/after banner immediately shows "Payroll projected Oct 30 → now Nov 7; original plan depends on unavailable inflow." Not a pre-rendered outcome: `POST /api/scenarios` writes a real scenario event, reprojects balances, and invalidates the old plan hash.
2. **0:12–0:30 — See the difficult math.** `POST /api/plan` runs the same optimizer used outside the demo. Funding requirement adjusts from **$1,519 savings** to **$3,709 savings** under the stated no-fee assumptions. Update cash-flow chart and strategy compare cards. Show rent, utilities and full statement still protected, checking floor $1k and savings floor $2k maintained.
3. **0:30–0:50 — AI investigates; policy holds.** CREAO recovery run starts asynchronously with real incident context; deterministic backend immediately proposes a candidate tagged `Needs approval`. Claude can explain why income timing changed the plan. The plan state cannot move to `POSTED` without a user-approved gateway call. Show `CREAO investigating` until a real result completes; if late, the approval path still works but **no claim of completed CREAO agent run** during that live sequence.
4. **0:50–1:10 — Human approval + real sandbox where verified.** Click `Approve`; system checks version/authorization and executes an actual supported Nessie **sandbox** savings-to-checking transfer where the accounts/capacity were verified. Show provider acknowledgment and updated scenario ledger **only after confirmation**. If the provider has not yet acknowledged, keep pending, then show audit evidence; for a guaranteed presentation, use the separately prepared **verified capture/video** as proof of an actual earlier test, and honestly label any present run pending/failed. Do not substitute a fabricated success response.
5. **1:10–1:30 — Defend the decision.** Open `Activity`: before/after state diff, policy decision, matching external reference if actual, rejected alternate if triggered, and reason "funding changed without using investments or borrowing." Demonstrate repeatability by modifying an input or using reset.

**Extended 3-minute pitch (actual judging rule):** ~1:30 on A, ~0:45 on B, ~0:30 differentiation/tech, ~0:15 evidence and ask, leaving little contingency. **Optional five-minute private walkthrough:** A for 2m, B for 2m, how-built for 1m; not the primary judging plan. The backup recorded video **opens with the failure/replan moment** per Hyphenate brief, shows the whole 90–120-second outcome, and distinctly labels sandbox vs simulation. Aim for a working demo independent of any model call latency; show a completed CREAO run in the pre-captured video only if it actually occurred.

### 3.6 Capital Studio supplementary demonstration (B)

Start with Ishayu's **$40k** tuition. Show $0 spendable cash above reserves, $145k securities with short-term basis, $18k crypto, and $400k property equity that is not cash. Compare selling stock, using the existing fictional preapproved line, and blended funding. The UI must make loan annualized interest versus one-off illustrative tax cost a **common 6-month comparison**, note that loan principal remains owed and collateral declines with market value, and show a 25% market-drop stress test. The home-equity financing row must say **"Not an existing facility—requires application"** and cannot enter feasible funding rankings. Finish by revealing a plan that honors reserves and an `Ask why` explanation tied to the actual deterministic results. A simple “cheapest” recommendation is not enough: explain conditional assumptions, settlement timing, tax rate and debt risk.

### 3.7 Demo resilience, evidence and submission

- **Seed determinism:** fixed `asOfDate`, canonical fixture JSON, immutable baseline per persona, `Reset` creates a new isolated session workspace. No network dependency for initial page rendering or financial calculations. No direct import of the user's real statements.
- **Network budget:** render UI initial state within 2 seconds locally on seeded data; local plan computation target `<300ms` for fixtures; model call after user trigger with 12s foreground budget; CREAO async run can complete later; Nessie adapter timeout max 6s per attempt and **no blind retry on uncertain write success**—query existing transaction/ref before retry to avoid doubles.
- **API outage rules:** when Anthropic/CREAO unavailable, deterministic recommendations remain functional, and UI truthfully marks agent explanation/investigation unavailable. When Nessie is unavailable, the application can run **local financial simulations**, but shows `Simulation only; Nessie not connected` and cannot claim sandbox posting. Incomplete partner integration gets logged in `docs/feature-cut-log.md` and excluded from sponsor submission claims.
- **Graceful actions:** loading spinners bounded; failed request explains exact provider and retry policy; stale plan approval disabled; null fields display `Not provided`; missing prices -> user-entered scenario mark with explicit source; inconsistent seed -> fail fast during development and disable affected scenario in production.
- **Benchmark:** `npm run benchmark` writes 10+ fixture results and tests 100% reserve/authorization compliance. Do not advertise financial savings unless numeric baseline difference is actually computed. Present measurable `time-to-replan`, cost delta and invalidations caught.
- **Submission deliverables:** `README.md` with architecture and clear running instructions; repo URL (private repo acceptable only if judges can actually access it—verify), one project screenshot, factual tech/sponsor list, `docs/demo-script.md`, 90–120s video and `docs/devpost-draft.md`, CREAO agent ID and legitimate shared run URL, Figma share URL and required design evidence, Notability artifact, real API request IDs redacted of personal data.

### 3.8 `/how-built` — technical credibility page

An accessible technical essay with an expanded Mermaid-derived architecture SVG or manually crafted React diagram, event lifecycle, data/source legend (`REAL SANDBOX`, `FICTIONAL SCENARIO`, `ACTUAL PUBLIC OBSERVATION`, `HYPOTHETICAL`), formula excerpts, boundaries between Claude/CREAO/optimizer/gateway, one immutable audit trace with matching request IDs, and **sponsor-by-sponsor evidence cards**. Each card says: `Service`, `Why it mattered`, `Actual operation invoked`, `Request/run/reference`, `Status`, `What is simulated`, `Proof URL`. Do not list a sponsor as integrated if API wasn't successfully called or qualification unmet. Distinguish sponsor challenges (Hyphenate/Visa/Microsoft) from actual external APIs (Claude, CREAO, Nessie, CRS, Convex, optional Auth0). Include an author/development disclosure (solo, fresh hackathon implementation) and prototype risk disclaimer. Add links to Figma artifact, Devpost and README when those links exist; otherwise mark unavailable without fake URLs.

---

## 4. Agent build instructions

**Address these instructions directly to the coding agent.** Do not ask the owner to re-answer anything already decided in this document. If a true blocking ambiguity emerges (e.g., undocumented permission, failed live integration, conflicting sponsor requirement), stop that integration, log it, and ask **one consolidated batch** of precise questions; continue unrelated approved phases only if safe. Never run unexplained destructive commands or secrets-bearing logs. No unrequested features. The owner is on **Cursor/macOS**, solo; work from scratch. Scope additions after feature freeze are prohibited.

### 4.1 Mandatory preflight: complete credentials request BEFORE implementation

Before creating source code or any repository, ask the owner for **all** credentials/project identifiers in one request. For each service, offer precise console access instructions; have the owner place secrets directly in local `.env` through a secure channel, **not pasted into a public chat, issue or PR**. Once supplied, verify each with a minimal **real** API call and document a redacted status `PASS/FAIL/NOT_PROVIDED`, latency, required permissions and error code in `docs/credential-verification.md`. **No application implementation or API-dependent code begins until this verification is reported to the owner.** If some optional service is unavailable, record an explicit cut decision rather than blocking the entire product. The agent must not claim tests passed if no credentials were supplied.

| Needed | Variable(s) / owner action | Minimal authorization test |
|---|---|---|
| GitHub CLI | `gh auth login` with repo creation + PR permission on personal account; Git username/email | `gh auth status`; use `gh api user` read-only |
| Convex | Convex account and dev project / deployment; `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` generated by dev CLI; optional `CONVEX_DEPLOY_KEY` for deployment only | `npx convex dev --once`/authorized benign query in dev environment, **not production** |
| Anthropic | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` enabled in account | single harmless Messages API request and check output/model |
| CREAO | `CREAO_API_KEY` **v2 project key** if v2, `CREAO_AGENT_ID`, `CREAO_API_BASE_URL`; owner creates hosted agent on agent.creao.ai; share-link mechanism | `GET /v2/me`, `GET /v2/agents/{id}`, one actual non-sensitive `POST /v2/runs` and poll to completion; stop if API generation mismatch |
| Nessie | `NESSIE_API_KEY`, `NESSIE_BASE_URL` from official challenge credentials; test customer/account IDs, or create sandbox fixtures after verification | safe authenticated GET of sandbox account; verified sandbox transfer only after isolated test accounts exist |
| CRS (conditional) | Test sandbox API credential(s), authorized Postman collection, test identity profile(s), correct product config; `CRS_BASE_URL`, provider-specific secrets | sponsor-provided harmless test-identity read/report order; do not use a real person's identifiers |
| Auth0 (optional) | `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, `APP_BASE_URL`; dashboard callback URLs | configured discovery/auth metadata and actual interactive test-login callback; never claim full login verified from public metadata alone |
| Figma | Figma access + edit/share rights, any agent feature availability and required challenge doc | create draft file and verify owner can open its share link; not a secret runtime API requirement |
| Notability | Notability install/account, if prize submitted | export/open genuine notebook artifact |
| Deployment (plan only) | Vercel account; optional `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`; GoDaddy awarded domain and DNS admin later | **No actual deployment or production credential calls** until owner explicitly requests; account readiness may be noted |
| Scenario/public data | Optional market quote API key if selected; no key required for cached validated FHFA data | harmless price quote / download with observable timestamp; use scenario marks if unavailable |
| Demo session | `DEMO_SESSION_SECRET` (32+ bytes random from `openssl rand -hex 32`) | local sign/verify cookie test only |

`.env.example` must have **placeholder variable names but no actual values**; `.gitignore` must include `.env`, `.env.*`, `!.env.example`, downloaded bank files, raw personal CSVs, any session-cookie dumps and provider credential responses. For Next.js some tools expect `.env.local`; store local values in `.env.local` or `.env` as appropriate, both ignored. Split `NEXT_PUBLIC_*` (never secrets) from server-only values. No token values in log, screenshots or audit data. Never use real checking account credentials. Bootstrap a separate demo-capability signing secret via CSPRNG.

### 4.2 Repository setup and required engineering discipline

After credential verification, create **private** repo `liquidity` in the owner's personal GitHub with `gh repo create liquidity --private ...` and verify owner/visibility. First commit must contain `README.md`, `.gitignore`, `.env.example`, `plan.md`, and `AGENTS.md` (if provided), with no source or key leaks. Use `main` protected where available; every phase is a separate branch named `phase/01-*` etc; submit its own GitHub PR to `main`; run acceptance + integration checks, then merge only after passing. Never bulk-merge failed checks. Make **small, atomic, descriptive conventional commits** within each phase (minimum two meaningful commits where work spans multiple files); no giant single-phase commit. Keep work branch clean. If GitHub network/permission makes PRs impossible, pause the repo workflow and ask; don't claim a PR exists when it doesn't.

**Development checks** after every phase: `npm run typecheck`, `npm run lint`, `npm run test`, phase-specific Playwright smoke test when UI exists, and actual integration call when a provider was added. Document exact command + result in PR; cannot call a provider integration passing based solely on mocked unit tests. Install only necessary dependencies; use a lockfile. No direct calls to third-party APIs from the browser.

**Readability and comments:** Every module exports a module-level description; every exported function/class and nontrivial internal function gets a clear JSDoc describing purpose, parameter units/types, return value, failure modes, and side effects. React function components document their props and state side effects. Inline comments explain non-obvious financial rules; no filler line-by-line explanations. Strict TS (`noImplicitAny`), Zod at every external boundary, enum discriminants, explicit error codes. Document schemas with versioning. A plan computation must be pure and deterministic given the identical versioned snapshot and assumptions. Isolate modules behind named interfaces; swapping a provider must not modify optimization code.

### 4.3 Phased development: dependency order and explicit acceptance gates

**Work schedule relative to the 9:00 AM PDT Oct 25 deadline:** Since time remaining is tight and may change while coding, use milestone and **hard stop** gates rather than rigid promises. Target the thin golden path before adding integration breadth; **feature freeze no later than 3:00 AM PDT October 25** (6 hours before deadline), final demo capture ready by **6:00 AM**, submission materials by **7:15 AM**, travel/check-in by **8:00 AM**. These are internal targets, not organizer guarantees. If the team is behind, **freeze earlier and cut P1/P2**. Never start optional integrations after freeze.

**Phase 0 — Credential verification and repo initialization (P0, gate).**
- **Build:** Ask complete credential batch, perform real smoke tests where possible, inspect latest API versions, list gaps. Then create private repo, README, ignored env, plan, AGENTS. Install skills only after reading exact linked skill content and verifying scope; no untrusted commands automatically.
- **Skills:** none for credential collection; Convex `convex` for setup later.
- **Acceptance:** credential report with statuses; `gh repo view ... --json isPrivate` true; `git status` clean; `git ls-files | grep -E '\.env$|Chase|transaction_download'` produces no secrets/raw files; sample `npm` later.
- **Integration:** credentials tested using genuine provider endpoints; mark missing optional connectors inactive. Owner acknowledges any unresolved mandatory provider before proceeding.

**Phase 1 — Thin vertical slice: seeded finance decision to UI (P0).**
- **Build:** Next.js/Tailwind skeleton, `/`, `/demo`, `/how-built` placeholders, design tokens, pure finance projection, Alex seed and minimal `GET /api/workspace`, `POST /api/plan`, a visible before/after failure injection, and versioned in-memory test fixture to start. Connect Convex storage in this phase, migrating ephemeral state to isolated session storage before phase completion; do not complete with an in-memory-only demo.
- **Skills:** Anthropic `frontend-design`, Vercel `react-best-practices`, Convex `convex`/`convex-expert`.
- **Acceptance:** Start locally, open `/demo` without auth, load Alex, compute `$1,519` conditional versus `$3,709` paycheck-delayed **net total** savings contribution under described no-fee assumptions; additionally schedule **at least $625 before Oct 29** so rent can be paid early without violating checking reserve, and display protected forecast vs conditional one correctly; original plan becomes stale on injected event. Refresh preserves session state. Reset restores original canonical values; no real provider needed for *this mathematical slice*.
- **Integration:** Playwright clicks delay/reset; stored Convex snapshot version increments; no cross-session data leak.

**Phase 2 — Finance engine completeness and fixture testing (P0).**
- **Build:** `money`, `dates`, `project`, `optimizer`, `taxLots`, `borrow`, `valuation`, `baselines`, risk flags, Jordan seed, 10–12 test-only personas, end-to-end unit/integration suite, results benchmark. Include account provenance and source labels.
- **Skills:** Convex `convex-verify` if supported, Vercel React best practices for visual result rendering. No invented external finance skill.
- **Acceptance:** all test cases in §3.4 pass and are visibly different; checked account balances reconcile; no double-count card payments or expected deposits; property equity never treated as credit; negative-balance, post-date, missing tax-lot, stale mark and over-limit candidate rejection; repeatability from same snapshot hash; `npm run benchmark` writes genuine metrics and baseline comparisons.
- **Integration:** `/api/plan` executes pure engine with persisted data for Alex and Jordan; UI displays actual plan output, not manually typed numbers.

**Phase 3 — Safety/approvals, durable audit and recovery hook (P0).**
- **Build:** state machine and role authorization, `POST /api/actions`, work items, event history, concurrency/idempotency; incident detector and CREAO recovery trigger interface with pending status (real integration Phase 4). User rejection triggers alternative proposal; denied attempts append audit events atomically.
- **Skills:** Convex `convex-authz`, `convex-reviewer`.
- **Acceptance:** all invalid transitions blocked, approval cannot be forged, 2 simultaneous submit clicks produce at most one executed event, old version cannot post, every transition has before/after hash + reason. UI distinguishes simulated posted ledger from actual provider confirmation.
- **Integration:** approval drawer and Activity timeline match persisted plan; reset removes current session view but retains test audit evidence as scoped/versioned history where intended.

**Phase 4 — Real Anthropic, CREAO and Nessie integrations (P0 with cut gates).**
- **Build:** server-side Claude explanation with schema-validated tools; CREAO hosted Recovery Investigator triggered by actual invalidation and real async poll, persist run ID + result; Nessie adapter with actual authenticated test account read and controlled sandbox transfer; detailed status/latency/trace evidence in `/how-built`.
- **Skills:** Convex `convex-expert`, Vercel `react-best-practices`. Use official vendor documentation, not a fictional sponsor skill.
- **Acceptance:** a real Claude reply based on current plan facts; a **completed real CREAO** investigation that selects/explains a valid candidate (not necessarily on-stage in <12s); a real Nessie sandbox read and transfer, with provider acknowledgment and exact result displayed; rejected/timeout provider call never becomes `POSTED`. Every provider has a direct request/response contract test against a permitted test account.
- **Integration:** run Scenario A from UI, audit actual agent calls, enforce approval then sandbox gateway; benchmark no model result can bypass policy. If any provider fails, log a **named sponsor cut** and preserve truthful simulation without claim of integration. Prioritize working product over sponsor count.

**Phase 5 — Full Capital Studio, responsive UI and sponsor design artifacts (P0).**
- **Build:** premium production-style `/` landing, polished `/demo` tabs/panels, `/how-built` explanatory diagrams, Capital Studio Jordan, tradeoff cards, time-series projection and finance-flow animation; Figma actual file/iterations/required artifacts; accessible status and error states; 375/768/1440px layouts; owner approves visual direction at checkpoint.
- **Skills:** Anthropic `frontend-design`, Vercel `react-best-practices`, `web-design-guidelines` review.
- **Acceptance:** both personas show correct calculated funding values; browser visual snapshot reviewed at 375/1440px; keyboard user can activate scenario and approval; text never claims an unexecuted transfer completed; no template-like default UI or unlicensed assets; optional screenshot diff baseline approved by owner.
- **Integration:** Playwright fully traverses A and B after page refresh; finance data untouched by CSS/animation changes; docs evidence reflects actual provider calls.

**Phase 6 — Optional sponsor add-ons (P1; cut liberally).**
- **Build:** CRS sandbox test identity integration providing **actually returned** credit feature to constraints if API credentials and safe dataset are supplied; Auth0 optional sign-in save-account flow only after anonymous-demo robustness; Notability real engineering/design notebook. Can also fetch authenticated public market/FHFA observations if time permits, outside golden path. Implement none after feature freeze.
- **Skills:** Convex `convex-authz`; Vercel `web-design-guidelines` for auth UX.
- **Acceptance:** each added integration gets real provider test and visible appropriate functional contribution; if cut, record exactly why and remove sponsor claims. Auth0 never blocks anonymous demo. CRS never asks user to enter real SSN. Notability process evidence is genuine.
- **Integration:** anon and auth paths independently load working scenario; no data crossover; source labels and provider timestamps accurate.

**Phase 7 — Hardening, metrics, demo rehearsal and feature freeze (P0).**
- **Build:** freeze source feature surface; fault injection for missing credentials, 401, 429, delayed agent >45s, Nessie duplicate/timeout, stale snapshot, 10+ fixture CI; optimize performance, refine loading/errors. Record short video that opens with Hyphenate “the moment”; screenshot; README; Devpost text; solo eligibility confirmation. Final dry run with Wi-Fi disabled for offline deterministic computations and enabled for actual sponsor verification.
- **Skills:** Vercel `web-design-guidelines`, `react-best-practices`, Convex `convex-verify`/`convex-authz`.
- **Acceptance:** full `npm run verify` green; ≥10 scenario outcomes checked; local first paint quickly with seeded data; A repeatably completes in 90–120 seconds including **documented contingency** for agent/provider latency; B interactive by 3-minute pitch finish; all secrets absent from git; `docs/sponsor-evidence.md` clearly distinguishes each actual API. No new features after this phase starts.
- **Integration:** run complete Playwright A+B demo three consecutive times, two with injected 429/timeout; confirm no false provider-success states. GitHub screenshot and video accessible to organizers. Separate Phases 7 source fixes from documentation-only Phase 8.

**Phase 8 — Deployment plan ONLY (final phase, P0 documentation; no deploy).**
- **Build:** prepare the ready-to-run §5 serverless deployment runbook, env mapping, domain/DNS steps, verification checklist, rollback instructions, expected costs, responsible account owners. Do not run `vercel deploy`, switch DNS, set production Convex keys, or enable production Auth0 callbacks unless owner separately authorizes actual deployment.
- **Skills:** Vercel `react-best-practices` for readiness, Convex `convex-deploy-guard` for dry-run awareness (without executing production changes).
- **Acceptance:** a second person could execute the runbook without guessing provider environment variables; all missing credentials identified; costs caveated; explicit stop before production deployment.
- **Integration:** documentation only; no real DNS or hosting changes. PR is reviewed/merged only after plan cross-checked against current app config.

**Mandatory scripts:** `npm run dev`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:integration`, `npm run test:e2e`, `npm run benchmark`, and `npm run verify` (`typecheck && lint && test && test:integration && test:e2e`). `npm run check:providers` only when owner has provided credentials; never silently treat skipped provider integration tests as a passing integration.

### 4.4 Priority and cut policy

**P0: product integrity** — seeded personas, A and B planner, projection, reserves, safe policy, persistence and audit, exceptional design, replayable demo, tests, honest error conditions, real Claude/CREAO/Nessie as first targeted integrations. **P1:** CRS, Auth0, Figma challenge-specific artifacts beyond design file, Notability, market/HPI public observations. **P2 / not planned:** Mana, Elastic, Coinbase x402, Apify, Bright Data, real bank linking, CSV import in UI, real brokerage APIs, actual asset liquidations, live HELOC origination, external MCP server, push notifications.

**No mocked sponsor calls.** A contract-test double is allowed in pure unit tests, but a provider qualifies as integrated only following an authenticated real test that demonstrates its role. Demo simulation is valid and must be visibly labeled; it is not proof of vendor API use. If a P0 integration costs more than a time budget compatible with feature freeze, cut it, explain in `docs/feature-cut-log.md`, update README and sponsor submission list, and keep the product functional.

**Track matrix and measurable proof:**

| Track | Why Liquidity fits | Evidence to provide | Stop condition |
|---|---|---|---|
| Overall / Best Solo / People-First / Technical | Distinctive working capital-planning agent, genuine recoverable scenario | Product impact, benchmark, architecture, solo build record | Solo eligibility not verified → urgent organizer check |
| Hyphenate | A cash-management analyst analogue: auditable, permission-constrained recovery; enterprise-facing extension | “Seats replaced” one-liner; self-improvement/trace discussion; video opens with failure; live input modification; measured outcomes; honest simulation | Don't claim formal enterprise finance fit or tool integration beyond actual evidence |
| Visa Reimagining Shopping | Funds purchase obligations safely and quantifies alternatives | Capital Studio purchase flow, responsible commerce decision UX | If judges expect checkout integration, don't misrepresent our scope |
| Microsoft Built for the Real World | Realistic persona, robust failure handling, measurable impact | Reproducible run, tests, constraints and cost/benefit | Product must work without a magical prompt |
| Anthropic Claude for Public Benefit | Narrow internship-income student/recent-grad community; Claude essential to explanations and decision interrogation | Real API calls, named community, user pain and a transparent proposed impact metric | Mere Claude call without community or impact story insufficient |
| CREAO AI-First / One-Person Company | Actual hosted Recovery Investigator doing substantive incident work | Agent ID, real completed run, shared run URL, evidence in README | Missing ID/link/agent not doing core work → no submission claim |
| Capital One Nessie | Sandbox bank accounts and real transfers | Real API test/correlation, `sandbox` UI label | No successful call → not qualified |
| Convex | Durable work items and append-only audit, per-session isolated data | Live mutations and versioned history | Local-only state → not qualified |
| CRS | Test-credit report informs an actual constraint or credit-related risk flag | Authorized test response, adapted fields and decision difference | Unavailable sanctioned test identity → cut |
| Figma (applicable categories) | Distinctive product design + documented agent workflow if used | Public share link, iterations, agent/Slides artifacts where rubric demands | Figma static plan alone not automatically enough |
| Auth0 | Optional genuine identity and workspace authorization | Working login/logout/save + ownership tests | Breaks instant anonymous demo → cut |
| Notability | Design/architecture decision notebook | Real notebook shared/exported | Decorative screenshot only → don't claim serious use |

**CREAO prize values:** Sponsor's latest Slack message supplied by owner lists $2,500 / $1,500 / $1,000 across three categories, differing from Devpost values. Record rather than silently reconcile; verify organizer-specified awards and allowed simultaneous submissions. Hyphenate's supplied track offers $8,000/$5,000/$3,000 and top-team interviews. Anthropic prize: Claude credits, Max plan, Applied AI office hours and HQ invitation, not a $5k cash grant.

---

## 5. Deployment plan (prepared, NOT implemented)

**Deployment gate:** Owner must explicitly approve deployment after local MVP is stable. Completing this section is **not authorization to deploy**. Do not create production infrastructure, register a domain, change DNS or bill cloud resources while executing this plan-only phase.

### 5.1 Selected architecture and service mapping

| Layer | Service | Rationale |
|---|---|---|
| Web/app + API | **Vercel**, Next.js App Router SSR + serverless Route Handlers | Fast GitHub import, HTTPS/CDN, env per environment, no VM administration |
| Stateful backend | **Convex Cloud** managed dev/prod deployments | Reactive/store state, atomic mutations, audit transactions, deployment URLs |
| Auth | **Auth0 Regular Web Application** (optional) | Hosted user login; no credential collection by app |
| AI / bank / credit | Anthropic / CREAO / Nessie / optional CRS | Server-side API calls only; environment-scoped keys |
| Static Figma/notes evidence | Public Figma share links, Notability export hosted in repo/public assets as allowed | Verifiable design/process artifacts |
| Domain | GoDaddy/MLH-provided domain DNS → Vercel | User-friendly project URL and auto HTTPS |
| Monitoring | Vercel Function logs + Convex dashboard; sanitized audit events | Debugging without leaking secrets |

**Costs/caveats:** Vercel hobby/education eligibility, rate/request limits, serverless execution limits and preview deployments vary; check current account limits. Convex free tier has query/write/storage/function limits; read official pricing rather than hardcoding quotas. Auth0 free tier restrictions, sponsor credits and model token costs vary by plan; CREAO may take minutes per async run and spend credits. Nessie may have sandbox operational limits; never hit non-sandbox accounts. GoDaddy/MLH domain acquisition/renewal terms depend on the promotion; check ownership/renewal cost. DNS could take minutes to 24–48 hours to propagate, so domain should **not** be required for judging. Expected deployment **hands-on work after credentials exist:** roughly 30–60 minutes plus DNS/SSL propagation and troubleshooting; these are planning estimates, not guaranteed completion times.

### 5.2 Ready-to-execute procedure (in this order)

1. Owner approves production deployment and supplies Vercel account access/domain name; check local `npm run verify` and that demo can reset/repeat. `gh repo view` confirms code. Rotate any keys exposed during prior testing.
2. Create **separate production Convex deployment** (do not reuse personal-development seed state); set required `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` to production values via the official CLI/dashboard after review. Apply schema and minimum approved production setup; production seed contains **fictional demo data only**.
3. In Vercel, **Import Git Repository** → select `liquidity` (private repo access must be authorized), framework Next.js, root directory `/`, build script `next build`, Node runtime compatible with current dependencies; deploy initially to a temporary `*.vercel.app` preview. Ensure Convex build/deploy ordering follows current official instructions (do not assume generic Next build deploys Convex functions).
4. Set production server-only variables in Vercel Project Settings → Environment Variables: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `CREAO_API_KEY`, `CREAO_AGENT_ID`, `CREAO_API_BASE_URL`, `NESSIE_API_KEY`, `NESSIE_BASE_URL`, `DEMO_SESSION_SECRET`, `CONVEX_DEPLOY_KEY` **only where build needs it**, optional CRS/Auth0 variables. Set `NEXT_PUBLIC_CONVEX_URL` as non-secret. Keep local `.env` ignored. Redeploy after changes; no keys in `NEXT_PUBLIC_*`, source or build logs.
5. If Auth0 is enabled, update the **Regular Web Application** callback, login/logout URLs and allowed web origins to include the Vercel host; configure `APP_BASE_URL`; verify route/SDK version. Anonymous `/demo` remains accessible with cookies; verify `SameSite`, Secure and redirect origin handling.
6. Add custom domain **after** owner receives MLH GoDaddy domain. In Vercel Project Settings → Domains add `example-domain.tld` and (optionally) `www.example-domain.tld`. Run `vercel domains inspect <domain>` or read dashboard to get **the exact records for this project**. At the **GoDaddy** DNS manager, for apex create/update `A` at `@` to the Vercel-provided value (general example often `76.76.21.21`, but use inspect output); for `www`, use Vercel-provided `CNAME` target (general example `cname.vercel-dns-0.com`). Remove conflicting records only after review; preserve MX/TXT for existing services. Do not change authoritative nameservers unless necessary. If prompted, add the unique TXT verification record.
7. Verify Vercel domain status, `dig A`, `dig CNAME`, HTTPS certificate and redirect/SSL. Vercel provisions TLS after DNS verification, though propagation can delay this. Keep the `*.vercel.app` fallback URL available.
8. Set read-only metrics/logging and sane request limits; restrict CORS and headers to your origins, cap agent invocation rate per anonymous session, prevent bots repeatedly triggering paid calls. Check no service keys exposed through HTML bundles or serialized props.
9. Execute post-deployment checklist below. Only then update README/Devpost with a working URL; if custom domain fails, provide fallback Vercel URL (if authorized and live).

**Post-deploy checklist:** `/` loads without auth; `/demo` initializes isolated Alex session; switch Jordan; reset works after refresh; payoff arithmetic passes known oracle; scenario injection invalidates old plan; approval is blocked on stale version; valid action produces correct backend event; provider status truthfully reflects real API; if sandbox connected, real Nessie transfer status reconciles; Claude answers current plan only; CREAO async status and stored outcome display; no private exports or secrets; `/how-built` matches actual implementation; Auth0 (if enabled) login/logout correctly isolates data; mobile 375px layout; Playwright A+B pass against public host; GoDaddy HTTPS and DNS stable; 404/500 and rate-limit behaviors informative; `robots`/privacy statement appropriate for fictional prototype; monitor for unauthorized/session cross-access.

**Rollback:** Save last known working Vercel deployment/commit; revert production alias or roll back deployment if a breaking build ships; keep previous Convex schema backward-compatible for rollback or restore approved backup to isolated environment after owner confirmation. Never reset production data to fix a demo failure without authorization.

**Verified deployment references:** <https://vercel.com/docs/domains/set-up-custom-domain>, <https://docs.convex.dev/client/nextjs/app-router/>, <https://github.com/auth0/nextjs-auth0>. All commands/options must be rechecked against the installed CLI/SDK version before actual deployment.

---

## 6. Skills reference

Only the following **publicly verified SKILL.md** packages are approved. They come from original maintainers, are relevant to this stack, and were checked via actual GitHub source/docs on October 24, 2026. Their repositories have active contemporary development; avoid asserting unverified precise star counts. Skills are **development instructions**, not guarantees of code quality or a license to ignore this plan. Review skill file/license before installing. Use only relevant skills in the specified phase; avoid installing giant unrelated packs. Cursor-compatible via `npx skills add` where documented.

| Verified skill | Source SKILL.md and install | Use | Phases |
|---|---|---|---|
| **Anthropic `frontend-design`** | <https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md>; `npx skills add anthropics/skills --skill frontend-design` | Intentional, non-generic visual direction, typography, full-quality React UI and landing storytelling | 1, 5 |
| **Vercel `react-best-practices`** | <https://github.com/vercel-labs/agent-skills/blob/main/skills/react-best-practices/SKILL.md>; `npx skills add vercel-labs/agent-skills --skill react-best-practices` | Next.js data boundaries, React rendering efficiency, bundle/waterfall reduction | 1, 2 (UI), 4, 5, 7, 8 (plan review) |
| **Vercel `web-design-guidelines`** | <https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md>; `npx skills add vercel-labs/agent-skills --skill web-design-guidelines` | Source-level accessibility, forms, interaction and UI critique. Skill fetches rule file; if network unavailable audit against locally documented WCAG checklist instead and mark skip | 5, 6, 7 |
| **Convex `convex` / `convex-expert`** | <https://github.com/get-convex/agent-skills/blob/main/skills/convex/SKILL.md>; `npx skills add get-convex/agent-skills` | Current Convex setup/schema/functions/type safety; route to expert before touching `convex/` | 1, 3, 4 |
| **Convex `convex-authz`** | <https://github.com/get-convex/agent-skills/blob/main/skills/convex-authz/SKILL.md>; from same verified pack | Catch impersonation, unsafe public queries and foreign-key ownership mistakes. Note anonymous sessions need capability-based checks; skill assumes an authenticated foundation for some fixes, so **don't blindly apply JWT-only fixes** | 3, 6, 7 |
| **Convex `convex-verify`** | <https://github.com/get-convex/agent-skills/blob/main/skills/convex/SKILL.md> (official index links bundled verify skill); same pack | Typed backend validation and negative authorization tests | 2, 7 |
| **Convex `convex-deploy-guard`** | <https://github.com/get-convex/agent-skills/blob/main/skills/convex/SKILL.md> (official index); same pack | Force explicit destination/consent before any deployment-affecting action | 8, documentation only |

**Separate verified testing tool (not misrepresented as a `SKILL.md`):** [Microsoft Playwright MCP](https://github.com/microsoft/playwright) is an official agent browser-control tool compatible with Cursor. It may be used in **Phases 1, 5, 7** for real browser smoke/visual workflows, but automated reproducible tests must still live in Playwright test files. Use `npx @playwright/mcp@latest` only after reviewing current instructions. Do not invent an official Playwright “SKILL.md” where none was verified. Official vendor docs for Anthropic/CREAO/Nessie/CRS/Auth0/Figma are **API references**, not necessarily skills.

**Skills installation hygiene:** Prefer pinning to a reviewed Git commit before production development if time allows, never execute unreviewed skill-provided shell commands, don't let skills overwrite `plan.md`, and never grant third-party scripts access to `.env`. Record any skill invocation in the phase PR when material.

---

## 7. Open questions and risks

This is a **decision register**. No unresolved issue should force the agent to guess during implementation; the fallback/cut rule is written alongside each risk. Items marked **requires owner/organizer** must be asked as concise grouped questions if they become blockers.

| Priority | Open issue / risk | Resolution or permitted fallback | Owner/action |
|---|---|---|---|
| **Critical** | Devpost says team size **2–4**, yet Best Solo Hack award exists | Seek written organizer confirmation **before submission**. Do not assume solo eligibility; preserve Slack response. If conflicting, follow organizer's actual ruling, not this plan. | Owner/organizer |
| **Critical** | 9 AM hard deadline and in-person 8 AM logistics | Adhere to 3-min pitch + 2-min Q&A, early feature freeze, prep Devpost by 7:15, venue by 8. Prioritize deliverables over optional APIs. | Owner |
| **High** | Sponsor creds and permissions not supplied | Credential phase asks one complete list; tests only actual services; cut optional provider if unavailable, no simulated “API success.” | Owner + agent |
| **High** | CREAO v1/v2 key and API mismatch; hosted-agent share link | Use verified v2 project key and hosted agent where supported; inspect actual account, complete real run; record ID/link. If unavailable, cut CREAO submission but keep recovery through deterministic engine. | Agent with owner creds |
| **High** | CREAO or Claude latency exceeds stage timing | Start async early, keep deterministic funding path immediate, label pending truthfully, use verified recorded prior run as backup. No fabricated completion. | Agent |
| **High** | Nessie sandbox transfer inconsistent or fails | Actual read/write/read-back with test accounts; if uncertain, stop further posting and mark status pending/unknown; offline scenario works separately and is clearly labeled. | Agent |
| **High** | Anonymous financial sessions in Convex risk cross-user access | HttpOnly signed capability cookie, hashed scope secret and ownership enforced server-side, negative cross-session tests. Don't expose public unscoped Convex actions. | Agent |
| **High** | Financial advice and false lending eligibility | Educational demonstration; no loan underwriting/credit recommendation with invented terms; no real-money movement, plausible assumptions and caveats. | Agent |
| **High** | Golden demo fragile because payment transfer and settlement may cross due-date dates | Test scheduling against business-day buffer and every intermediate balance; if no feasible transfer timing, return infeasible and show genuine exception. Avoid hidden assumptions. | Agent |
| **High** | Conditionally expected income treated as guaranteed | Two forecast lanes; display dependency and protected affordability; invalidate stale plans on event. | Agent |
| **Medium** | Figma contest has category-specific Slides/agent proof | Owner provides sponsor brief or coding agent reads linked official rubric; complete eligible artifact; if not, pursue only proven category. | Owner + agent |
| **Medium** | Anthropic public benefit impact not externally validated | Do not invent interviews. Present concrete intended population, measured scenario proxy and honest validation plan. Ask two actual users only if owner has time; label findings accurately. | Owner |
| **Medium** | CRS sandbox requires test identity/config | Use authorized test accounts/fixtures only. If unavailable, log cut; do not invent scores. | Owner + agent |
| **Medium** | Auth0/Convex version-specific integration complexity | Auth0 optional; anonymous demo works independently. Do not block shipping or claim Auth0 use without a working login. | Agent |
| **Medium** | Factual market/home prices unavailable / rate limits | Demonstrate scenario marks with explicit labels; fetch FHFA/quotes outside live path only, source and timestamp necessary. Never fake live provider output. | Agent |
| **Medium** | Property valuation overprecision | Use FHFA ratio where actually observed, caution that regional appreciation is not appraisal; provide manual override. | Agent |
| **Medium** | Optimizer cannot truly globally optimize arbitrary mixtures | Clearly describe bounded deterministic candidate enumeration and baseline evidence; no unsupported global optimality claim. | Agent |
| **Medium** | Taxes and loan terms oversimplified | Illustrative configurable assumptions, common horizon, separated risk, no personalized tax advice. | Agent |
| **Medium** | GitHub private repo not accessible to judges | Verify organizer instructions and add reviewer access or permitted public mirror only with owner approval and no secrets. | Owner |
| **Medium** | Design owner requested final approval | Present finalized responsive UI screenshot/prototype at Phase 5 checkpoint, adjust tokens without expanding scope. | Owner |
| **Medium** | Deployment domain not yet owned / DNS timing unknown | Document Vercel default domain and GoDaddy steps; do not deploy without approval; judged demo remains local. | Owner |
| **Low** | Notability sponsor evidence ambiguous | Real notebook of product decisions/process if tool available; otherwise drop. | Owner |
| **Low** | Source seed JSON from earlier discussion uses finite example symbols and metadata | Use plan values as canonical or import **synthetic-only** seed with validation; never treat examples as live account balances. | Agent |

**Explicit exclusions:** Browser CSV ingestion, live banking aggregation, loan origination, actual payments outside a sandbox, investment sales, real-time brokerage orders, automated x402 spend, universal agent MCP server, customer PII collection, continuous push/email, and a production regulatory-compliance claim. Future product strategy may consider these, but they are not requested MVP features.

**Official sources for future verification:** [Cal Hacks Devpost](https://cal-hacks-13-0.devpost.com/); [CREAO v2 key smoke test](https://developer.creao.ai/docs/v2/me), [CREAO run](https://developer.creao.ai/docs/v2/runs/create), [CREAO results](https://developer.creao.ai/docs/v2/runs/get); [Nessie API docs](https://prod.nessieisreal.com/docs); [CRS sandbox docs](https://www.crscreditapidocumentation.com/); [FHFA HPI](https://www.fhfa.gov/house-price-index); [Convex Next.js App Router](https://docs.convex.dev/client/nextjs/app-router/); [Auth0 Next.js SDK](https://github.com/auth0/nextjs-auth0); [Vercel custom domain](https://vercel.com/docs/domains/set-up-custom-domain). Sponsor Slack messages quoted by owner supersede older conflicting prize **amounts**, but technical capability must still be verified by real API tests.

---

## 8. Manager review Q&A

**Review method:** The original design draft was challenged from the perspectives of a demanding engineering manager, an enterprise finance judge, and a skeptical first-time user. The questions below document identified defects and how the **final revised plan above** addresses each one. These answers are implementation decisions, not claims that code or provider integrations already exist.

### 8.1 Engineering manager: adversarial review and changes

**Q1 → Isn't the scope enormous for one person before 9 AM?**
**A:** Initial problem: too many integrations and six screens could derail the MVP. **Change:** fixed three pages, two user-visible personas, thin demo path in Phase 1, P0/P1/P2 and 3 AM feature freeze; features cut by documented rule (§§3.2–3.7, 4.3–4.4). If necessary, keep a perfect offline financial demo and abandon sponsor claims rather than present broken APIs.

**Q2 → How can it "continuously monitor" if there is no background system?**
**A:** Initial language implied always-on surveillance. **Change:** hackathon implementation performs event-triggered and user-triggered recalculation; in-app status checks while a run is active. Background CRON and notifications are excluded. Landing copy avoids promising 24/7 live syncing (§§1, 2.1, 3.2, 7).

**Q3 → Isn't the main demo mathematically impossible or artificially dramatic?**
**A:** Initial scenario was ambiguous about whether payroll delay creates insolvency **and ignored the fact that rent must be funded before the Oct 30 paycheck under a two-business-day payment buffer**. **Change:** an exact *total funding* oracle: `$1,519` savings with paycheck versus `$3,709` without; schedule an **early $625 top-up** before the buffered rent date, then remaining funding after the confirmed paycheck; account for settlement and intermediate reserve invariants. It is a changed funding plan, not fabricated insolvency (§§2.4, 3.4–3.5).

**Q4 → Does `safe to spend` quietly count unconfirmed payroll as real money?**
**A:** Initial risk: overstatement of liquidity. **Change:** separate conditional/protected forecast lanes; protected safe-to-spend excludes unconfirmed inflows; unverified inputs flag uncertainty (§§2.4, 3.3).

**Q5 → What if a transfer is approved twice, or the underlying balances change during approval?**
**A:** Initial risk: duplicate or stale writes. **Change:** versioned plan hash, server-side policy recheck, atomic transitions, idempotency keys, persisted provider references and concurrent-button tests (§§2.3, 2.5, 4.3).

**Q6 → Why not let Claude calculate everything?**
**A:** Initial risk: hallucinated dollar amounts or unsafe instructions. **Change:** strict read-only model tools, pure deterministic TypeScript finance engine, shared immutable calculations and policy gateway; no execution tool exposed to the model (§§2.4–2.5).

**Q7 → How is CREAO doing actual core work rather than a superficial API invocation?**
**A:** Initial risk: decorative sponsor integration. **Change:** hosted CREAO Recovery Investigator owns the incident explanation and recovery proposal with a real async run. It cannot override the optimizer; one real completed run and public sponsor evidence required (§§2.5–2.6, 4.4).

**Q8 → What if CREAO takes several minutes on stage?**
**A:** Initial risk: frozen 90-second demo. **Change:** async start/poll, persistent pending status, immediate deterministic plan, truthful fallback and pre-recorded **actual** prior run if available (§§2.5, 3.5, 3.7).

**Q9 → Are we lying about the Capital One API by generating fake balances?**
**A:** Initial risk: mixing fictional and provider-sourced data. **Change:** source/verification metadata on every field, real Nessie read/transfer required for integration claim, simulation explicitly labeled and kept separate (§§2.3, 2.6, 3.7, 4.3).

**Q10 → What happens if Nessie accepts a transfer but the HTTP response times out?**
**A:** Initial risk: retries duplicate the transfer. **Change:** no blind write retries, preserve `UNKNOWN` external status, read provider state/reference before safe retry, never display posted without confirmation (§§2.5, 3.7).

**Q11 → How do anonymous users get secure persisted demo state?**
**A:** Initial risk: public Convex functions would leak any demo session. **Change:** signed HttpOnly capability session, hash in Convex, strict per-session ownership, server-mediated access, negative cross-session tests (§§2.3, 4.3).

**Q12 → Is real estate equity being counted as spendable cash?**
**A:** Initial risk: false financial advice. **Change:** separate asset, debt, approved facility, and merely hypothetical borrowing opportunity; HPI estimate cannot create an available credit line (§§2.3–2.4, 3.6).

**Q13 → Aren't a loan APR and a capital-gains tax estimate being compared on incompatible time horizons?**
**A:** Initial risk: misleading choice. **Change:** explicit funding/repayment horizons, cost breakdown, remaining principal disclosure, separate collateral risk, and no claim of apples-to-apples true economic utility (§§2.4, 3.6).

**Q14 → Is the optimizer genuinely optimizing or just presenting canned choices?**
**A:** Initial risk: demo-only hardcoded output. **Change:** deterministic candidate generator with constraints, true calculated scenarios and 10+ varying fixtures; displayed answers derive from functions, not screenshots or handwritten numbers; explicitly only best among enumerated candidates (§§2.4, 3.4, 4.3).

**Q15 → Why is there a CSV parser in the frontend if judges won't use it?**
**A:** Initial risk: wasted scope. **Change:** no browser CSV import. Past real transactions informed **offline** generation of synthetic demo data only; synthetic assets enter via seed files. Long-term onboarding remains a verbal roadmap (§§2.2, 3.4, 4.4).

**Q16 → Why would we build more than two personas?**
**A:** Initial ambiguity about scope. **Change:** two visible demos only; ≥10 hidden deterministic fixture personas for test coverage, with specific edge-case matrix (§§3.4, 4.3).

**Q17 → Are external API credentials verified before coding, as requested?**
**A:** Initial risk: scaffold first, then discover missing permission. **Change:** Phase 0 full credential inventory and real smoke tests, then private repository; cut/log missing optional services and report status before implementation (§4.1–4.3). Tests cannot "pass" unprovided credentials.

**Q18 → Why do we have repo PRs if the schedule is tight?**
**A:** Initial risk: version workflow slows solo builder. **Change:** small component-sized phases and lightweight PR descriptions with check gates; required per owner's instructions, but never merge broken changes or pretend PRs exist (§4.2–4.3).

**Q19 → Won't deployment consume the entire night?**
**A:** Initial risk: real DNS/hosting setup before core works. **Change:** deploy *only if explicitly authorized*, last phase produces ready-to-execute serverless runbook. Local demo is full product; Vercel default domain would be fallback if later deployed (§§4.3 Phase 8, 5).

**Q20 → Is the interface distinct enough to win a design award?**
**A:** Initial risk: generic fintech cards. **Change:** warm editorial investment-terminal system, traceable funding visualization, typographic hierarchy, motion restrictions, Figma iterations, screenshot and accessibility reviews, owner visual checkpoint (§§3.1, 4.3 Phases 5/7).

**Q21 → Are sponsor challenges being misrepresented as actual APIs?**
**A:** Initial risk: conflating a judging track with an integration. **Change:** §2.6 table and `/how-built` distinguish **built with** (API verified) from **entered into** (challenge criteria). A missing real API means no integration claim (§§2.6, 3.8, 4.4).

**Q22 → Does the plan include hidden personal finance information?**
**A:** Initial risk: raw uploaded bank histories in source. **Change:** explicit ban on real exports in repo, no personal identifiers in synthetic seed, provenance labels, `.gitignore` verification, sanitized logs and screenshots (§§2.2–2.3, 4.1).

**Q23 → Is Figma just a design plan—does that actually qualify?**
**A:** Initial risk: overconfident prize entry. **Change:** actual Figma file with iterations; verify current per-category rubric (agent use, Slides, public link where required); submit only qualifying categories (§§3.1, 4.4, 7).

**Q24 → Does it satisfy Hyphenate's enterprise requirement?**
**A:** Initial risk: consumer-only story may not be office-of-CFO finance. **Change:** frame agent role as small-business cash analyst extension; emphasize finance-role autonomy, permissions, traceability, recovery; candidly acknowledge enterprise evaluation may favor stronger ERP-like integrations. Do not rewrite whole consumer product solely for prize (§§1, 3.5, 4.4).

**Q25 → Is the UI readiness benchmark fabricated?**
**A:** Initial risk: aspirational numbers phrased as achieved. **Change:** performance/financial metrics are explicit *targets* until `scripts/benchmark.ts` and screenshot/video evidence actually run. No fictitious annual savings (§§1, 3.7, 4.3).

### 8.2 Likely judge questions and evidence-backed talk tracks

**Q: How is this different from Monarch, Origin or Sequence?** → “Those tools are strong at tracking, advising or rule-based routing. Our prototype specifically models a **time-dependent funding obligation**, computes competing feasible strategies across cash and assets, then manages an auditable approval and recovery when assumptions change. You can edit inputs live and watch the same optimizer recalculate. We are not claiming the broader categories are unoccupied.”

**Q: What's technically hard here?** → “Maintaining **two forecasts for confirmed vs expected inflows**, enforcing cross-account reserve and settlement constraints, avoiding double-counting obligations, ranking strategies across different instrument costs, and safely replaying stale or failed actions with a permissioned event log. It's deterministic finance, integrated with bounded language agents.”

**Q: Why do you need Claude?** → “Claude turns dense, constraint-driven outputs into understandable, evidence-linked explanations and lets users ask what-if questions in natural language. It cannot invent balances or execute transfers; the deterministic engine does the calculation.”

**Q: Why CREAO rather than another Claude prompt?** → “CREAO runs a **separate hosted Recovery Investigator** when plans become invalid. Its real run examines the incident and proposes recovery in a structured form, which the same backend validator accepts or rejects. We show the actual hosted agent ID/run evidence if it completed.”

**Q: Would you trust this with real money?** → “Not yet; this is a fictional-account prototype using sandbox banking operations. The design already enforces separation of agent proposals, human approval and gateway execution, and stores an audit event for each step. Production banking permissions, regulations, liability, fraud and security work remain future requirements.”

**Q: Why not sell stocks instead of borrowing?** → “The answer depends on available tax lots, liquidity reserves, borrowing terms, repayment horizon and collateral risk. We show both the modeled cash cost and separate material risks; a hypothetical credit offer cannot fund a real obligation.”

**Q: Why is the card pay-off on its due date rather than at purchase?** → “With an active purchase grace period and full statement payment, an early payment may not save card interest. Timing depends on due dates, statement cycles, reserves and incoming cash. Liquidity optimizes the payment obligation over time, rather than each swipe in isolation.”

**Q: Does owning a $900k house mean the user can borrow from it instantly?** → “No. We estimate market value/equity for context, but an unapproved HELOC is explicitly excluded from available capital. Our interface separates *wealth* from *funds accessible by the deadline*.”

**Q: Why would someone pay for this?** → “The customer hypothesis is people with fragmented finances and time-sensitive obligations who value avoiding missed payments, unnecessary liquidations and manual planning. We'd test willingness to pay against reliably measured avoided costs and user interviews after the hackathon. We don't claim validation yet.”

**Q: What's the real measured impact?** → “For this demo, we can report the optimizer's reserve/due-date success across our **10+ varied fixtures**, the exact changed funding requirement in the delayed-paycheck case, and detected/blocked invalid actions. These are prototype test outcomes, not observed financial savings in the wild.”

**Q: What is real versus simulated?** → “The personas, holdings and many prices are fictional; the finance calculation and policy engine genuinely execute; Claude and CREAO calls are real only if their provider status shows a successful invocation; Nessie operations are **sandbox real** only when the provider acknowledgement is recorded. The page shows this distinction per source and event.”

**Q: Can judges change the scenario live?** → “Yes. They can adjust obligation amount or delay expected income, then rerun the same engine. If they ask for an impossible case, we display an honest infeasibility/shortfall instead of forcing a pretty answer.”

**Q: How does the product handle a provider outage?** → “The deterministic plan remains available on verified fictional data, but any affected external status changes to pending/failed. No stale plan can authorize a transaction, and the audit trail records the failure. We never present a mocked success as a live bank result.”

**Q: What's next after Cal Hacks?** → “Secure read-only bank aggregation and verified investment/tax-lot data, more rigorous optimization and legal/regulatory review, broader financial scenario coverage, eventual opt-in bounded execution and ongoing monitoring. The initial wedge remains irregular-income young professionals.”

**Q: How does this address the Anthropic public-benefit community?** → “Our named initial group is internship-income college students and recent graduates managing credit cards, assets and uneven cash flow. We can measure whether the tool reduces unsafe funding plans and planning effort in controlled tasks; we won't imply formal evidence of social impact that hasn't been collected.”

**Q: Why this company/seat for Hyphenate?** → “We're demonstrating the work of a cash-management analyst—tracking obligations, detecting a funding-plan exception, developing a replacement and escalating authorization. We also acknowledge this is a consumer-first prototype and that a production office-of-CFO deployment would require ERP integration and organizational role controls.”

**Q: Why should we believe a solo hacker built it this weekend?** → “The repository contains small dated commits, separate phase PRs, tests and the architecture walkthrough. It uses off-the-shelf libraries and sponsor APIs, but its financial decision engine and app code are newly implemented for this event.”

---

**End of plan.** The next coding-agent action is **Phase 0's consolidated credential request**—not unrequested coding, deployment, new product features, or account-credential collection inside an unauthenticated webpage.
