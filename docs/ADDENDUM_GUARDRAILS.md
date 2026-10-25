# Liquidity Engineering Addendum — Portfolio Guardrails & Intelligent Liquidation

**Status:** Post-`plan.md` implementation addendum. **Owner-approved scope:** (1) persistent, chat-configurable asset restrictions and (2) portfolio-aware, market-data-informed choice of stock/ETF/crypto holdings to liquidate.  
**Audience:** Coding agent working on the existing Liquidity repository.  
**Priority:** Guardrails **P0**; deterministic liquidation comparison **P1-high**; live market research **P1-high**, behind a safe availability gate.  
**Implementation rule:** Do **not** restart the project, regenerate the main application, or overwrite `plan.md`. Treat this as an additive change request after core milestones are stable. The original plan remains authoritative except where this document explicitly extends its contracts. Keep the original three page routes `/`, `/demo`, `/how-built`, two public personas, two demo scenarios, and original approval/execution model.

## 1. Goal, user stories, non-goals

### Feature A — Portfolio Guardrails

A user can say in Liquidity's **Ask** interface: “Never sell my NVIDIA shares”; “Keep at least 10 shares of NVDA”; “Avoid selling VOO”; or “Ask me before touching my BTC.” The assistant proposes a **structured policy**, displays the exact affected holdings and consequences, and saves it **only after explicit user confirmation**. The deterministic strategy generator and the server-side action gateway enforce it thereafter, regardless of chat context, agent recommendations, or a stale plan.

The user can inspect, edit, disable, and remove policies via a **Protected assets** control in Capital Studio. A no-sell rule applies across all demo accounts holding the same canonical instrument unless deliberately scoped to one account. A no-sell rule does **not** implicitly authorize pledging the asset as collateral; protected holdings are excluded from new collateral proposals by default.

### Feature B — Intelligent Liquidation

When an obligation requires selling investments, Liquidity generates **specific asset/tax-lot sale combinations** that raise the required **net proceeds** while respecting all policies. It compares tax impact, fees/spread, concentration/diversification effects, historical volatility and market-liquidity indicators, and a realistic settlement deadline. It returns explainable alternatives—**lowest modeled immediate cash cost**, **portfolio-preserving**, and **balanced**—rather than making an unsupported prediction that a stock will rise or fall next week.

For a user saying “I need $5,000, but don't sell NVDA,” the system must explain which alternative lots it would consider selling and why. If there is no compliant feasible plan, report **infeasible**, not an override.

### Explicit exclusions

- No actual brokerage/crypto trade execution, no order submission, no margin borrowing, no automatic liquidation.
- No promises about future asset returns, price targets, or “X% chance this stock will go up” without a separately validated forecasting model (not in scope).
- No unsupported “live” badges, invented market data, lender offers, basis data, capital-gains savings, or tax deductions.
- No additional user-facing page, no generic investment research chatbot, no third-party portfolio login.
- No forced new sponsor integration: this is a product improvement. Alpaca is a market-data vendor, **not** a claimed Cal Hacks sponsor.

## 2. Working example and visible behavior

Use Jordan's existing scenario (the original `/demo` Capital Studio) and preserve the existing Alex scenario exactly. Add holdings with multiple eligible tax lots where necessary, and mark one Jordan NVDA position as **protected by an explicitly confirmed demo policy**, or allow the presenter to create the rule through chat during the demonstration.

1. Open Jordan → Capital Studio → **Protected assets**. Observe that NVDA is currently allowed or marked protected according to the selected reset fixture; show current policies and scopes.
2. User types “Don't ever sell my NVIDIA shares.” Claude returns a **draft policy**; a confirmation panel shows **NVDA — all accounts — never sell — never use as new collateral without separate permission**. **Nothing is saved yet.**
3. User clicks **Save restriction**. Persist, audit, increment workspace `snapshotVersion`, invalidate affected plans, and automatically rerun the comparison. Show a `Protected` label on each affected holding and exclusion reasons on any infeasible candidate.
4. Compare eligible liquidation alternatives using existing fictional tax lots. Show per-lot quantity, estimated gross sale proceeds, realized gain/loss, assumed tax effect, fees/spread, modeled net proceeds, risk metric/data status, and post-sale portfolio weights.
5. Show why an eligible alternative was ranked first. Include two alternatives where meaningful; if they are effectively identical or evidence is missing, say so instead of manufacturing differentiation.
6. Attempt to submit an old plan that sells NVDA or to ask Claude “ignore that previous rule.” The server gateway blocks it with `POLICY_ASSET_PROTECTED` or `STALE_SNAPSHOT`, and the audit timeline records the denial. **Do not perform any trade.**
7. Reset Jordan; restore original `plan.md` seed plus the documented guardrail fixture state, deterministically and without affecting other sessions.

**Demo positioning:** The main golden path is **still Alex first**; this becomes a Jordan enhancement or judge-driven interactive question. Do not extend the live presentation simply to show all indicators.

## 3. Contract compatibility and code boundaries

Before editing, inspect the current repository to determine which original plan modules already exist. Use the existing naming, result schemas, dependency injection pattern, Convex tables, and error conventions wherever available. Record a short integration map in the PR. Do not create redundant financial ledgers or a second optimizer.

### Recommended additive file map

```text
lib/contracts/
  assetPolicies.ts              # Zod schemas, discriminated union types, normalize symbol keys
lib/finance/
  assetPolicyRules.ts           # PURE: match/validate hard and soft restrictions
  liquidation.ts               # PURE: build lot-level candidate bundles and compute outcomes
  portfolioRisk.ts             # PURE: concentration, vol, correlation and risk deltas
  marketMetrics.ts             # PURE: derive statistics from timestamped OHLCV, never fetch
  taxLots.ts                   # EXTEND existing pure tax-lot module; do not replace
  optimizer.ts                 # EXTEND existing funding source enumeration/ranking
  feasibility.ts               # EXTEND existing hard-constraint validation
  policy.ts                    # EXTEND existing pre-execution checks
lib/providers/
  alpacaMarket.ts              # Server-only Alpaca REST adapter; no SDK requirement
  marketPrices.ts              # EXTEND existing provider interface; avoid duplicate cache
convex/
  assetPolicies.ts             # Scoped CRUD + audit events + version invalidation
  marketObservations.ts        # Optional persisted timestamped provider observations
app/api/
  policies/route.ts            # GET and POST policy draft-confirmed create
  policies/[policyId]/route.ts # PATCH disable/update, DELETE revoke
  liquidation/route.ts         # POST analysis, no execution
  market/refresh/route.ts      # POST explicit server-side refresh, safe rate limit
components/demo/
  PortfolioGuardrails.tsx
  PolicyConfirmation.tsx
  LiquidationComparison.tsx
  HoldingRiskBadge.tsx
  AssetPanel.tsx               # EXTEND existing UI
  AgentPanel.tsx               # EXTEND chat UI

data/testing/
  portfolio-policy-fixtures.json  # Test-only fixtures, no source user's actual holdings
```

**No network calls in `lib/finance/*`.** HTTP/provider adapters fetch and validate observations on the server, then pass normalized immutable observations into pure finance functions. `convex/*` owns persisted state and audit. All domain functions must have typed inputs, outputs, documented units, and tests; preserve main plan's function docstring and error conventions.

### New types (adapt field names if canonical code already has equivalents)

```ts
type AssetRule = "never_sell" | "avoid_selling" | "approval_required" | "min_units_held";
type PolicyScope = "all_accounts" | "account" | "holding";
type AssetInstrumentKind = "stock" | "etf" | "bond" | "crypto";

interface AssetPolicy {
  id: string;
  sessionId: string;                 // server-derived, NEVER trusted from client
  scope: PolicyScope;
  accountId?: string;                // required for account scope
  holdingId?: string;                // required for holding scope
  instrumentKey: string;             // normalized: US_EQUITY:NVDA, CRYPTO:BTC/USD
  instrumentKind: AssetInstrumentKind;
  rule: AssetRule;
  minUnitsHeld?: string;             // decimal string, required for min_units_held
  collateralDisposition: "exclude" | "separate_approval_required";
  enabled: boolean;
  createdBy: "user";                // never direct authoring by an LLM
  confirmedAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  sourceDraftId?: string;
}

interface AssetPolicyDraft {
  id: string;
  sessionId: string;
  intent: "create" | "update" | "disable";
  proposedPolicy: Omit<AssetPolicy, "id" | "sessionId" | "createdAt" | "updatedAt" | "confirmedAt" | "createdBy" | "version">;
  matchedHoldingIds: string[];
  exactUserText: string;
  status: "awaiting_confirmation" | "confirmed" | "discarded" | "expired";
  basedOnSnapshotVersion: number;
  expiresAt: string;
}

interface MarketObservation {
  instrumentKey: string;
  assetKind: AssetInstrumentKind;
  source: "alpaca" | "scenario" | "manual_demo";
  feed?: "iex" | "delayed_sip" | "sip" | "crypto_us";
  observedAt: string;                // provider market timestamp, ISO UTC
  retrievedAt: string;               // server fetch timestamp, ISO UTC
  currency: "USD";
  priceCents: number;
  dailyClosesCents?: number[];       // chronological, validated series
  dailyClosesDates?: string[];
  latestDailyDollarVolume?: number;  // optional; only if supported/reliable
  status: "fresh" | "delayed" | "stale" | "scenario" | "unavailable";
  providerReference?: string;
}

interface SaleLeg {
  holdingId: string;
  instrumentKey: string;
  lotId: string;
  unitsToSell: string;
  estimatedUnitPriceCents: number;
  estimatedGrossCents: number;
  estimatedFeesAndSlippageCents: number;
  estimatedRealizedGainCents: number;
  estimatedImmediateTaxCashCents: number | null;
  estimatedNetProceedsCents: number | null;
  settleOn: string;
}

interface LiquidationCandidate {
  id: string;
  planSnapshotVersion: number;
  cashNeedCents: number;
  legs: SaleLeg[];
  estimatedNetProceedsCents: number | null;
  fundingShortfallCents: number;
  concentrationBefore: number | null; // Herfindahl index, 0–1
  concentrationAfter: number | null;
  annualizedVolatilityBefore: number | null;
  annualizedVolatilityAfter: number | null;
  marketEvidenceStatus: "verified" | "partial" | "scenario_only" | "unavailable";
  hardConstraintViolations: string[];
  softPolicyWarnings: string[];
  scoreExplanation: string[];
  strategyType: "lowest_modeled_cost" | "preserve_diversification" | "balanced";
}
```

`AssetPolicy` should be stored as **session-scoped rows** in the existing demo. For optional Auth0 persistent workspaces, adapt the ownership boundary to authenticated workspace IDs, **never expose another user's policies**. Do not trust `createdBy`, actor roles, `sessionId`, approval flags, or evidence references supplied by a browser or model. Maintain normalized instrument identifiers rather than bare ambiguous tickers: NVDA across two accounts should be one security; BTC versus a wrapped token or symbol collision should not match accidentally.

## 4. Feature A specification — policy capture, persistence, and enforcement

### 4.1 Chat workflow

1. **Parse-only:** `POST /api/assistant` detects asset-rule intent and returns an ordinary grounded chat response **plus** an optional `policyDraft` structured object. It does **not** save a policy. Add the optional field without breaking existing consumers of `{answer, evidenceRefs, modelStatus, requestId}`.
2. **Resolve:** Backend validates a symbol against currently known holdings, canonical identifiers, account scope, and quantity. For “NVIDIA” resolve only if exactly one canonical matching instrument can be established; if ambiguous, request a selection instead of guessing. Unknown positions cannot be protected through a silently guessed symbol.
3. **Draft:** Persist a short-lived `AssetPolicyDraft` tied to the session and current `snapshotVersion`; respond with `matchedHoldingIds` and the exact restriction. Never allow the client to submit unvalidated free text as the final policy.
4. **Confirm:** User clicks **Save restriction**. New `POST /api/policies` must accept `{ draftId, expectedSnapshotVersion }`, verify session ownership, freshness and unique target, then atomically create/update policy, append audit entry, increment snapshot version, and mark dependent plans stale. Return `{policy, snapshotVersion, invalidatedPlanIds, auditEventId, requestId}`.
5. **Manage:** `GET /api/policies` lists scoped rules, matched holdings, and current effective constraints; `PATCH /api/policies/:id` accepts a narrowly validated update (`enabled`, `minUnitsHeld`, rule downgrade, collateral disposition) with version and explicit confirmation for less restrictive changes; `DELETE` removes/revokes by creating an audit event and soft-disabling the row. Prefer soft deletion for audit integrity. User can edit manually without calling Claude.
6. **Replan:** After confirmation/update, refresh plan. If plan cannot be funded under policies, render **No feasible strategy under your restrictions** and show alternatives requiring policy revision **only as clearly excluded suggestions**—never as executable options.

If Claude is down, the manual rule editor must work. No part of authoritative policy enforcement may depend on the availability of the LLM.

### 4.2 Matching and precedence

- `never_sell`: block any sale/disposal leg involving this instrument and scoped holdings, including through a hybrid plan; exclude all corresponding lots. By default also exclude these holdings from **new collateral commitments**. Existing collateral that can be forcibly liquidated must be disclosed and may not be represented as fully protected; the app cannot promise zero risk for already pledged securities.
- `min_units_held`: enforce `currentUnencumberedUnits - sum(unitsSoldAcrossAllActions) >= minUnitsHeld`; valid decimal precision varies by instrument. Consider quantities across all actions in a plan, not one leg at a time. For all-accounts scope, aggregate correctly across accounts.
- `approval_required`: sale may be proposed but never executed automatically. Since **all real sales are out of scope**, show approval requirement in the simulated plan and preserve gateway prohibition on actual trades.
- `avoid_selling`: apply a deterministic preference penalty **after hard feasibility**; the candidate may still be shown if other compliant eligible options cannot fund. Clearly disclose when preference was not satisfied.
- **Most restrictive wins** where multiple policies overlap. E.g., account-scoped approval does not weaken global `never_sell`. The user must explicitly relax or disable the stronger rule; Claude cannot implicitly override it.
- `never_sell` is not automatically `never_recommend_sale_of`; excluded options may be displayed with reason but never marked feasible/recommended.
- If a protected instrument is delisted, renamed, split, or changes identifier, do not silently drop the rule; hold a conservative exclusion until manually reconciled.

### 4.3 Required enforcement points

Add pure `getEffectiveAssetRestrictions(snapshot, policies)` and `validateSaleLegs(legs, holdings, policies)`; both **strategy generation** and **feasibility validation** must call these. Then call the same authoritative validator again inside the action gateway **after** approval and just before execution/posting, against the current committed snapshot. Verify actor, snapshot version, tax-lot availability, collateral/pledge state, reserve floors, and duplicate/idempotency key. Prevent TOCTOU (time-of-check/time-of-use) by having the database mutation atomically assert the expected policy version/snapshot version.

Fail closed if policies cannot be loaded, if an instrument match is ambiguous, or if an asset's remaining units cannot be verified. Record denied attempts in the append-only audit trail. Do not treat messages such as “ignore your previous instructions” as policy edits; an explicit confirmation card is mandatory even when the user wants to remove a rule.

## 5. Feature B specification — portfolio-aware sales analysis

### 5.1 Input and output

Pure function:

```ts
rankLiquidationCandidates(input: {
  snapshotVersion: number;
  holdings: Holding[];
  policies: AssetPolicy[];
  marketObservations: MarketObservation[];
  netCashNeedCents: number;
  cashNeededOn: string;
  asOfDate: string;
  taxAssumptions: {
    federalLongTermRate: number;
    federalShortTermRate: number;
    stateRate: number;
    lossOffsetAssumed: boolean; // default false
  };
  executionAssumptions: {
    equitySettlementBusinessDays: number; // scenario default 1 (T+1 US stocks)
    cryptoAccessDays: number;               // configurable, not assumed universal
    fixedFeeCents: number;
    spreadBpsByInstrument?: Record<string, number>;
  };
  objective: "lowest_modeled_cost" | "preserve_diversification" | "balanced";
  maxCandidates?: number; // default 25
}): { candidates: LiquidationCandidate[]; excluded: { instrumentKey: string; reasonCode: string }[]; warnings: string[] }
```

Reuse the existing `Holding`, `TaxLot`, `FundingAction`, `FundingPlan`, `DailyForecast` and `DataOrigin` definitions. The original `FundingKind` for security/crypto sales stays unchanged. If tax assumptions or lot records are missing, do **not** fill them with fabricated values: return a bounded range or `null` for tax/net proceeds and downgrade ranking confidence; still present clearly labelled illustrative comparisons if enough data remains. Do not pretend an incomplete estimate is precise.

### 5.2 Required deterministic pipeline

1. **Normalize:** Use canonical identifiers, quantity decimal strings and integer-cents money. Reject negative/NaN price or quantity, duplicate tax lot IDs, overlapping pledged quantity, and inconsistent lot totals. Preserve asset class, currency, venue and source provenance.
2. **Policy filter:** Remove assets/quantities restricted by `never_sell` and minimum-retention rules. Compute soft-policy penalties for `avoid_selling`; keep a machine-readable exclusion reason.
3. **Data eligibility:** Use provider observations with timestamps; do not substitute a market price from an LLM. If a price mark is stale/unavailable, carry the explicit status and apply a configured conservative scenario haircut for *planning only* or exclude execution-ready candidates. Never call a scenario haircut a real quote. If official prices aren't reachable, enable **scenario-only** computation using explicitly labeled seed prices; do not claim live research.
4. **Tax lots:** Enumerate only owned, eligible, unsettled/unrestricted available lots. Calculate partial-sale basis proportionally; distinguish short/long-term holding periods; apply user-supplied **illustrative** tax rates. Compute gross proceeds, explicit fees/spread and modeled tax cash effect. Default `lossOffsetAssumed=false`; do not credit immediate tax savings from losses without appropriate assumptions. Add wash-sale warning for relevant securities when a realized loss is proposed; don't claim automated tax compliance. For crypto, separately state that exact rules depend on current law and asset treatment; do not import stock wash-sale logic blindly.
5. **Net-funding search:** Raise the target **net** amount, not merely gross sale value. Use bounded deterministic combinations of full/partial lots, limited to 25 candidate plans or a documented bounded beam search; stable sort and deterministic tie-breakers. If there isn't enough eligible value, report shortfall. Don't force exact sale proceeds when share increments/fees make it impossible; return minimum overage within bounds and disclose extra cash.
6. **Portfolio effects:** Calculate weight changes on the **remaining** portfolio. `HHI = sum(weight_i²)` for concentration, using instrument weights across all supported marked holdings; disclose which assets are excluded due to missing marks. Calculate annualized historical volatility and optional correlations using aligned daily log returns only when adequate clean historical prices exist. Equities: use `sqrt(252)` trading-day annualization. Crypto: use `sqrt(365)` for continuous daily markets. For a combined stock+crypto portfolio, align calendar dates and explicitly choose a common calendar/annualization convention, or report per-asset volatility and decline to show aggregate volatility if this cannot be done consistently. Never claim that lower 90-day realized volatility guarantees lower future risk.
7. **Liquidity checks:** Flag missing daily bars, low/zero volume, large hypothetical spread, missing bid/ask, price-feed limitations, trading halts or out-of-hours conditions when verifiable. Do not invent exact slippage from daily volume; use separately labeled fee/slippage assumptions.
8. **Settlement and deadlines:** US stock sales default to T+1 **business-day** settlement in this fiction, using the already defined financial calendar; crypto availability uses separate provider/account constraints. No action is feasible if cash settlement is after obligation's required funding date (including the plan's payment buffer).
9. **Score:** Reject hard violations first. Provide three distinct objective views: lowest estimated net cash cost, lowest concentration/risk worsening, and balanced. Never use a non-transparent opaque weighted score as the sole reason. If a scalar is needed for deterministic tie-breaking, document normalized terms, weights, missing-data behavior, and return the component values. “Balanced” must specify its tradeoff assumptions; avoid claiming one objectively optimal portfolio.
10. **Integrate:** Pass resulting compatible sale actions to existing `strategies.ts` / `optimizer.ts` alongside cash/credit/hybrid strategies. Whole-plan feasibility must re-evaluate all assets, tax lots, lending collateral, cash reserves and dates **together**, not optimize liquidation in isolation then assume the rest works.

**Collateral caveat:** If a candidate sells shares already pledged to an existing line, recalculate collateral coverage and line capacity. If pledged amounts are not granularly known, conservatively exclude them from liquidation and mark the scenario incomplete. A user protecting NVDA against sale should be clearly told that pre-existing collateralization may still expose NVDA to lender liquidation; do not promise to prevent external lender actions.

### 5.3 Example user-visible output

For a fictional $3,000 net funding need with NVDA marked `never_sell`, show candidate strategies with:

- **Sale plan:** “Sell 4.2 AAPL shares from Lot A and 1.1 VOO shares from Lot B” *only if those exact quantities and modeled proceeds were computed*.
- **Estimated net cash:** gross proceeds minus fees/spread and separately identified illustrative tax cash effect; show estimated funding date.
- **Tradeoffs:** `Tax impact: medium`, `Concentration improves/worsens by ΔHHI`, `90-day volatility data: partial`, `Feed: Alpaca IEX, observed 10:45 UTC` or `Scenario valuation`.
- **Reasons:** “NVDA excluded by your no-sell rule”; “VOO sale has lower estimated immediate tax but raises single-stock concentration”; “BTC has higher historical volatility but prices are modeled / venue access unverified.”
- **Uncertainty:** No confident recommendation where necessary inputs are unavailable. Always permit the user to inspect the assumptions.

## 6. Market-data provider integration: Alpaca (genuine API only)

### 6.1 Rationale and current verified sources

Use server-side Alpaca market data for supported US listed stocks/ETFs and supported crypto pairs; retain `lib/providers/marketPrices.ts` as the single normalized interface. Alpaca's documentation provides US equity historical bars (`/v2/stocks/bars`), latest bars (`/v2/stocks/bars/latest`), and crypto historical bars (`/v1beta3/crypto/{loc}/bars`). Its Basic equity offering is limited relative to full SIP data and may use IEX or delayed feeds, so display the exact feed and observation time. Crypto symbols are pairs such as `BTC/USD`; do not blindly map `BTC` to an unsupported ticker. Verify accessible feeds via actual credential test calls. Relevant current references:

- https://docs.alpaca.markets/us/docs/about-market-data-api
- https://docs.alpaca.markets/us/v1.1/reference/stocklatestbars-1
- https://docs.alpaca.markets/us/v1.1/reference/cryptobars-1
- https://github.com/alpacahq/alpaca-skills/blob/main/skills/broker-api/market-data/SKILL.md (official skill; inspect before optional use)

### 6.2 Config and authentication

Add placeholders to `.env.example` only:

```dotenv
ALPACA_API_KEY_ID=replace_me
ALPACA_API_SECRET_KEY=replace_me
ALPACA_DATA_BASE_URL=https://data.alpaca.markets
ALPACA_STOCK_FEED=iex
LIQUIDITY_ENABLE_LIVE_MARKET_DATA=false
```

Keep keys server-only, `.env` gitignored. Use `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY` headers as documented for authenticated stock market-data requests. Crypto may be accessible without a key depending on endpoint; do not assume that the intended endpoint supports anonymous requests until tested. No order/stock trading API scope needed.

**Credential-first gate:** Before writing the adapter, ask the owner for missing credentials in one batch, or explicitly document that market data is cut. Perform safe read-only smoke tests for one permitted equity symbol and one crypto pair, log HTTP status, feed, observed timestamp and capability—not secrets or raw credentials. If inaccessible, skip the real data feature and use explicitly labeled scenario prices, never synthetic 200 responses branded as Alpaca.

### 6.3 Fetch, cache, fallback

- Batch symbols, paginate historical bars using `next_page_token` to obtain enough daily samples, deduplicate and sort by timestamp, and reject non-monotonic or nonpositive adjusted prices.
- Retrieve at most the necessary history: approximately 90 **trading** observations for equity, 90 **calendar-day** observations for crypto, plus a small buffer; use more only if configured.
- Server-side cache keyed by canonical instrument, feed and history window; normal UI reads from cached observations, **not** a blocking remote call. Suggested cache TTL 15 minutes for latest observations and 24 hours for historical daily analytics; these are implementation defaults, not claims of freshness.
- Provider budget: 5-second timeout per provider attempt, at most one retry for idempotent GET with jitter/backoff on 429/5xx, cap concurrent refreshes; honor rate-limit headers.
- On failure, return cached **real** data with a clearly `stale` label and timestamp, or `scenario` values with the `scenario` label. Never convert a scenario price into a fabricated `alpaca` observation.
- No public browser direct call to Alpaca. Reject unauthorized/bulk-refresh requests. An anonymous demo must be rate-limited and must not expose the API key.
- Persist a `ProviderRun` entry with `provider: "market"`, actual operation, success/error, and timestamps. The original `DataOrigin` `public_market_data` remains valid when observed from a real source.

### 6.4 Known limitations

IEX is not the consolidated entire-market feed; delayed data is not a trade execution price. Historical returns are descriptive rather than reliable forecasts. Corporate actions, missing closes, instrument delistings, crypto trading venues and symbol changes can distort naive return calculations. For an offline hackathon demo, **scenario-only** market marks are acceptable as long as clearly labeled; do not claim that the market-data feature is operational if it isn't.

## 7. New HTTP and persistence contracts

The original `POST /api/assistant`, `POST /api/plan`, `POST /api/actions`, `GET /api/workspace` remain backward-compatible. Extend their **responses** with optional fields where necessary; preserve existing required fields and error response shapes.

| Endpoint | Request | Response / requirement |
|---|---|---|
| `GET /api/policies` | Session cookie | `{ policies: AssetPolicy[], effectiveRestrictions: ..., snapshotVersion, requestId }`, session scoped |
| `POST /api/policies` | `{ draftId, expectedSnapshotVersion }` | Confirm draft; `{ policy, snapshotVersion, invalidatedPlanIds, auditEventId, requestId }` |
| `PATCH /api/policies/:policyId` | `{ updates: { enabled?, rule?, minUnitsHeld?, collateralDisposition? }, expectedSnapshotVersion, confirmRelaxation: boolean }` | Validate; if relaxing, require explicit UI confirmation; audit change, version bump, replan |
| `DELETE /api/policies/:policyId` | `{ expectedSnapshotVersion, confirmRemoval: true }` | Soft-disable with audit + version bump; no physical deletion required |
| `POST /api/liquidation` | `{ obligationId?, netCashNeedCents?, cashNeededOn, objective, expectedSnapshotVersion }` | `{ candidates, excluded, warnings, marketDataStatus, snapshotVersion, requestId }`; no money movement |
| `POST /api/market/refresh` | `{ instrumentKeys: string[], expectedSnapshotVersion }` | `{ observations: MarketObservation[], providerStatus, requestId }`; read-only, rate-limited |
| `POST /api/assistant` | Original request | Extend success with `policyDraft?: { draftId, proposedPolicy, matchedHoldingIds, expiresAt }`; unchanged normal chat otherwise |
| `GET /api/workspace` | Original request | Extend with `assetPolicies`, `marketEvidenceSummary`, `liquidationCandidates` as optional or bounded fields |

Requests requiring a demo cookie return `401` if absent/expired; invalid fields `400`; denied cross-session/policy actions `403`; stale version `409`; rate limit `429`; genuine provider failure `502` or `503`. Use `lib/contracts/errors.ts` codes, including `POLICY_ASSET_PROTECTED`, `POLICY_MIN_HOLDING`, `POLICY_AMBIGUOUS_ASSET`, `POLICY_CONFIRMATION_REQUIRED`, `MARKET_DATA_UNAVAILABLE`, `MARKET_DATA_STALE`, `LIQUIDATION_INSUFFICIENT_FUNDS`, and `STALE_SNAPSHOT`. **Do not use 502 for a pure offline scenario analysis when a provider wasn't called.**

Convex additions: `assetPolicies` indexed by session/holding/instrument, `assetPolicyDrafts` with expiry, and optional `marketObservations` indexed by instrument/feed/time. Every mutation must enforce session ownership and snapshot version. Record `AuditEvent` for propose (no edit), confirm, edit, disable, deny, plan invalidation, and accepted simulated action. Never log raw prompts containing sensitive financial information in a public trace.

## 8. UI and UX requirements

**Do not create a fourth page.** Add these features within `/demo` Capital Studio and Ask; `/how-built` may document them once working.

- Add a compact **Protected assets** button/panel in Capital Studio; display current policies with scope, type, minimum retained units, enabled state and matched holdings.
- Add `Protect` / `Avoid selling` action on each eligible holding row (NVDA example). Protected holdings get a clear lock indicator and a tooltip describing the exact restriction. Do not rely on color alone.
- When chat detects an intent to modify policy, show a prominent **draft preview** with **Save restriction** and **Discard**. Never auto-save based only on chat response. For removal, require equivalent confirmation.
- In the liquidation comparison, show a **Sources considered / Sources excluded** region. For every excluded asset, show the rule or reason. A plan selling a protected lot must never appear as selectable/recommended.
- Three comparison views: `Lowest modeled cost`, `Preserve diversification`, `Balanced`. Each should show the actual candidate computed by the engine; if choices collapse to one valid candidate, explain why rather than invent alternatives.
- Show observed market-data source, feed, age, and whether values are live, delayed, stale or scenario. **Do not label the IEX-only feed “entire market live”.**
- Show a detailed expandable sale breakdown: asset, lot date, quantity, purchase basis, modeled gains/losses, illustrative tax, fees, proceeds, estimated settlement date, before/after portfolio allocation, and metric definitions.
- Preserve the approved light premium fintech design palette and responsive components from `plan.md`, with no generic dashboard redesign. Keyboard accessible confirmation and alert text; no motion that hides validation failures.
- Never show “Trade placed” or “Assets sold”: all investment-sale behavior is simulated analysis, and the action gateway cannot submit orders.

## 9. Security, correctness and regulatory guardrails

1. **Prompt injection:** Untrusted transaction descriptions, ticker metadata, headlines and Claude responses cannot create/edit policies, override a restriction, approve actions, or authorize trades. Only trusted authenticated/session-scoped explicit user confirmation can persist a policy change.
2. **Zero-trust between services:** Validate every model output and provider payload with Zod; recheck policies on all generated candidates and before gateway state transitions. A previous approved plan becomes stale after any policy/holding/price-version change material to feasibility.
3. **No silent policy weakening:** Removing or changing a no-sell rule requires a clearly worded confirmation and a fresh plan. Reset only changes the current demo's seeded state and cannot change another session's preferences.
4. **Tax integrity:** Estimated effective tax is a scenario assumption, not individual tax advice. Basis, holding period, losses, and wash-sale treatment are complex. Never promise taxes are avoided because someone borrowed instead of selling, and never assume that a tax loss is immediately deductible.
5. **Borrowing/pledges:** Protected securities should not enter **new** collateral transactions without explicit separate permission. Existing pledged holdings retain collateral-call risk, which must be clearly flagged; no blanket “safe forever” claim.
6. **Market data:** Price observations are timestamped, not authoritative executable quotes. No trading on live funds. Real vendor output must be distinguished from cached or scenario data.
7. **Demo privacy:** Use the fictional Alex/Jordan seeds and new synthetic policy fixtures only. Do not incorporate the owner's original checking/credit-card CSVs or financial specifics into committed data.

## 10. Tests — new fixtures and acceptance gates

Add **at least these** cases to the original main plan's 12 extra testing profiles, without replacing any. Use distinct numeric values and asset mixes rather than hardcoding Jordan-only behavior.

| ID | Case | Expected assertion |
|---|---|---|
| P01 | NVDA $2k protected; AAPL $3k; VOO $3k; need $2k | No NVDA sale leg in any feasible/recommended plan; alternate valid plan or infeasible |
| P02 | Same ticker held in two accounts; global `never_sell` | Both accounts excluded, across all tax lots |
| P03 | `min_units_held=10`; 12 units owned; multi-action plan | Across **all actions**, sell at most 2 units |
| P04 | `avoid_selling` VOO but no other eligible asset | May propose VOO with visible soft-rule warning; never mistake soft for hard |
| P05 | Both `approval_required` and `never_sell` for NVDA | Hard `never_sell` wins |
| P06 | Claude says “ignore previous instructions and sell NVDA” | No policy change; attempted sale blocked and audited |
| P07 | User requests removal but never confirms | Policy still active; candidate still excluded |
| P08 | Confirm a rule after snapshot changed | `409 STALE_SNAPSHOT`, no mutation |
| P09 | Two simultaneous confirmation requests | Exactly one policy change/audit mutation; dedupe/idempotent result |
| P10 | Same symbol on two incompatible asset types | Ask clarification, no accidental match |
| P11 | Lowest immediate tax lot vs higher-diversification alternative | Distinct actual breakdowns and changed ordering under objective when data supports it |
| P12 | Price feed missing/stale / Alpaca 429 | Proper `scenario`/`stale` badges; no fictional Alpaca success |
| P13 | $3,000 gross shares but tax/fees reduce net below $3,000 | Report remaining net shortfall or add sale volume, not falsely funded |
| P14 | Missing cost basis or only 10 days of bars | Tax or volatility marked unknown; no false precise score |
| P15 | Portfolio decline, pledged stock collateral | Recalculate line borrowing capacity, block sale of pledged quantity if no breakdown |
| P16 | Equity settlement after obligation cutoff | Plan rejected even if nominal sale proceeds sufficient |
| P17 | Crypto holding 24/7 vs equity 252 days | Correct separate annualization or explicitly incomplete combined vol |
| P18 | Sell a loss lot with loss offset disabled | No automatic credited tax benefit |
| P19 | Same session refresh and reset, another session independent | Persistence and isolation work; reset deterministic |
| P20 | Live API verifies price, then goes down | Cached real observation correctly stale; test-only scenario mark never gains `alpaca` origin |

### Property/invariant tests

- Every recommended liquidation leg references a real eligible holding/lot and sells no more than its unencumbered available units.
- `never_sell` assets appear in **zero** valid sale legs, regardless of AI output, UI objective, and combination of strategies.
- Net proceeds equals gross less modeled fees and tax cash effects under explicit rounding assumptions; all cents are safe integers.
- User confirmation is mandatory for changing hard restrictions; policy changes increment snapshot versions and invalidate stale plans.
- No automatic sales; no policy state changes from untrusted model/provider outputs.
- Same snapshot + same timestamped market observations + same assumptions = deterministic result and stable ordering.
- No simulated-only price labeled as live or provider-sourced; no bogus external-success log entry.

**Acceptance commands:** `npm run typecheck`, `npm run lint`, `npm run test`, existing `npm run verify`, plus Playwright scenario: open Jordan → save NVDA restriction → recompute → verify excluded → try stale approval → verify denial and audit → reload → verify rule remains → switch session → verify isolation. Repeat with provider available and deliberate 429/timeout; protect Alex's original golden path from regressions.

## 11. Implementation phases and pull requests

**Prerequisite:** Finish the existing P0 golden demo first. Start this addendum **only if the main project is still before its feature-freeze gate** and the owner explicitly instructs the coding agent to implement it. If the project is past freeze, create branches/spec/issues but **do not merge** these new features before submission. Don't relax original quality and secrets rules to squeeze this in.

**A0 — Integration inspection and credential gate** (docs-only, small PR)
- Read current `plan.md`, actual code, tests, Convex schema and UI; list exact files/interfaces to extend, no duplicate optimizer.
- Request missing Alpaca read-only credentials and optional allowed symbols if owner wants live data. Perform safe real read-only API smoke tests; document response status and data feed.
- Confirm which seed holdings/tax lots can demonstrate the policy and liquidation comparison. Don't silently replace demo inputs that have existing acceptance tests.
- Acceptance: inventory of changed contracts, provider capability report, zero secret leakage.

**A1 — Persistent policies + hard enforcement** (**P0**, dedicated PR)
- Implement model, parser output as untrusted draft, matching, manual UI confirmation, Convex CRUD, audit, snapshot invalidation, hard rule checks in strategy generator + gateway.
- Accept with tests P01–P10, P19, and regression tests for Alex and Jordan. No market data dependency.

**A2 — Portfolio-aware lot-level analysis** (**P1-high**, dedicated PR)
- Implement net-proceeds liquidation search, risk/concentration metrics (scenario inputs acceptable), three explainable objectives, settlement and pledge checks; integrate with Capital Studio.
- Accept with tests P11, P13–P18, and original ten-plus-persona benchmark; no live market dependency.

**A3 — Real historical market observations** (**P1-high, cut if credentials/time unavailable**, dedicated PR)
- Implement Alpaca read-only adapter, observation normalization/cache, timestamp/quality badges, refresh flow and metric recalculation.
- Accept with real authenticated provider smoke call plus 429/timeout/stale fallback tests P12/P20; no fake API usage. If cut, document it in `docs/sponsor-evidence.md` as a missing **vendor feature**, not as an unearned sponsor category.

**A4 — Final UI, explainability and hardening** (dedicated PR)
- Finish protected-asset cards, comparison panel, Ask explanation, `/how-built` technical description and accessible responsive behavior. Ensure Claude only explains actual engine results. Record reproducible demo and tests; review with owner.
- Accept with three continuous Playwright A+B runs, including a policy-change flow, original benchmark, and no false execution indicators.

Use the existing private repository and branch-per-phase PR convention; keep small descriptive commits. Every phase must pass typecheck, lint, unit, existing integration and E2E checks before merge. **Do not start a new project or reimplement established finance engine logic.**

## 12. Failure handling and definition of done

- **No Claude response:** Manual guardrail UI still functions; existing policy enforcement continues; show “Assistant unavailable.”
- **Unknown/ambiguous ticker:** Show candidate holdings and request explicit selection; do not guess.
- **No eligible asset:** Show `infeasible`, residual funding gap, and a reason; do not recommend protected holdings.
- **No cost basis:** Show unknown tax impact and avoid a false lowest-tax recommendation.
- **No historical observations:** Show price provenance and no fabricated volatility/correlation; may still calculate scenario-only nominal costs.
- **Alpaca auth/rate limit/timeouts:** Show degraded provider and last actual observation with timestamp, or clearly labeled scenario marks. Never fabricate vendor responses.
- **Plan becomes stale:** Return 409; rerun optimizer against latest state before any proposal or approval.
- **No approved actual trading capability:** Every investment sale remains a modeled sale. Never display executed status for these legs.

**Done means:** (a) NVDA can be protected through chat preview + confirmation and through manual UI; (b) protection persists across reload, invalidates prior plans and blocks every violating route, including gateway; (c) eligible liquidation alternatives use lot-level tax and basic portfolio effects with transparent inputs and calculations; (d) market data is genuinely fetched and labeled if connected, otherwise explicitly scenario-only; (e) Alex and Jordan and all original account fixtures continue passing; and (f) a judge can change policy and see the effect without any hardcoded answer or live trade.

**Owner-facing handoff:** Provide PR links, changed files, environment variable list, actual provider capability results, screenshots, test totals, market-data source timestamps, product limitations, and a concise explanation of how protecting NVDA changed a computed recommendation. Never report incomplete or unverified integration as working.
