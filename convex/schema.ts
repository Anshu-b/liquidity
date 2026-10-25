/**
 * @module
 * Convex schema.
 *
 * Every mutable row carries `sessionId` and is indexed with that field first.
 * The plan's logical index names (`byPersona`, `bySessionTimestamp`) are
 * implemented as session-scoped indexes so a query cannot scan another demo.
 * No deployment is configured. `npx convex dev` is intentionally not run until
 * a `CONVEX_DEPLOY_KEY` or a logged-in CLI session exists. See `convex/README.md`.
 *
 * Field names match `lib/contracts`. Cent fields are numbers and must be integers.
 * Agent B may add indexes. Renaming a field that exists in the contract requires
 * a contract pull request.
 */
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  creditTerms,
  dailyForecast,
  fundingAction,
  provenance,
  taxLot,
  workCommand,
} from "./validators";

const accountKind = v.union(
  v.literal("checking"),
  v.literal("savings"),
  v.literal("brokerage"),
  v.literal("stock"),
  v.literal("etf"),
  v.literal("bond"),
  v.literal("crypto"),
  v.literal("property"),
  v.literal("credit_card"),
  v.literal("line_of_credit"),
  v.literal("mortgage"),
);

const workState = v.union(
  v.literal("NEW"),
  v.literal("PROPOSED"),
  v.literal("NEEDS_INFO"),
  v.literal("APPROVED"),
  v.literal("EXECUTING"),
  v.literal("POSTED"),
  v.literal("REJECTED"),
  v.literal("FAILED"),
  v.literal("CANCELLED"),
);

export default defineSchema({
  /**
   * Anonymous demo session. `secretHash` is SHA-256 of the cookie secret.
   * The secret itself is never stored. `snapshotVersion` is the compare-and-swap
   * counter. History rows also go in `snapshotVersions`.
   */
  demoSessions: defineTable({
    sessionId: v.string(),
    secretHash: v.string(),
    personaId: v.union(v.literal("alex"), v.literal("jordan")),
    snapshotVersion: v.number(),
    contractSchemaVersion: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
    /**
     * SHA-256 of the latest audit event. Writers patch this on every append so
     * optimistic concurrency serializes the hash chain.
     */
    auditHead: v.string(),
  }).index("by_session", ["sessionId"]),

  /** Cloned seed header for one session. Not a global unscoped persona row. */
  personas: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    seedKey: v.string(),
    displayName: v.string(),
    scenarioLabel: v.string(),
    asOfDate: v.string(),
    fictional: v.literal(true),
  }).index("by_session", ["sessionId"]),

  /** `FinancialAccount` plus the owning session. */
  accounts: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    accountId: v.string(),
    kind: accountKind,
    name: v.string(),
    balanceCents: v.optional(v.number()),
    marketValueCents: v.optional(v.number()),
    creditLimitCents: v.optional(v.number()),
    availableCreditCents: v.optional(v.number()),
    outstandingBalanceCents: v.optional(v.number()),
    apr: v.optional(v.number()),
    apy: v.optional(v.number()),
    statementBalanceCents: v.optional(v.number()),
    currentBalanceCents: v.optional(v.number()),
    minimumDueCents: v.optional(v.number()),
    dueDate: v.optional(v.string()),
    statementCloseDate: v.optional(v.string()),
    gracePeriodAssumed: v.optional(v.boolean()),
    institution: v.optional(v.string()),
    providerAccountId: v.optional(v.string()),
    creditFacility: v.optional(
      v.union(v.literal("credit_card"), v.literal("sbloc"), v.literal("heloc"), v.literal("other")),
    ),
    creditTerms: v.optional(creditTerms),
    observation: provenance,
    includedInForecast: v.boolean(),
    fundingEligible: v.boolean(),
    executionEnabled: v.boolean(),
  }).index("by_session_and_persona", ["sessionId", "personaId"]),

  /** `Holding` plus the owning session. Lots are nested. */
  holdings: defineTable({
    sessionId: v.string(),
    holdingId: v.string(),
    accountId: v.string(),
    assetKind: v.union(
      v.literal("stock"),
      v.literal("etf"),
      v.literal("bond"),
      v.literal("crypto"),
    ),
    symbol: v.string(),
    units: v.string(),
    unitPriceCents: v.number(),
    estimatedMarketValueCents: v.number(),
    lots: v.array(taxLot),
    collateralPledged: v.boolean(),
    observation: provenance,
  }).index("by_session_and_account", ["sessionId", "accountId"]),

  /** `Property` plus the owning session. Equity is not a cash balance. */
  properties: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    propertyId: v.string(),
    locationRegion: v.string(),
    boughtOn: v.string(),
    purchasePriceCents: v.number(),
    outstandingMortgageCents: v.number(),
    hpiOriginal: v.optional(v.number()),
    hpiLatest: v.optional(v.number()),
    indexSeriesId: v.optional(v.string()),
    estimateDate: v.optional(v.string()),
    estimatedValueCents: v.optional(v.number()),
    valuationMethod: v.union(
      v.literal("manual"),
      v.literal("fhfa_ratio"),
      v.literal("scenario_assumption"),
    ),
    observation: provenance,
  }).index("by_session_and_persona", ["sessionId", "personaId"]),

  /** `Obligation`, ordered by due date within a session. */
  obligations: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    obligationId: v.string(),
    type: v.union(
      v.literal("rent"),
      v.literal("credit_card_statement"),
      v.literal("utility"),
      v.literal("purchase"),
      v.literal("invoice"),
    ),
    title: v.string(),
    amountCents: v.number(),
    dueDate: v.string(),
    status: v.union(v.literal("upcoming"), v.literal("projected"), v.literal("paid")),
    verified: v.boolean(),
    minimumPaymentCents: v.optional(v.number()),
    accountId: v.optional(v.string()),
  }).index("by_session_and_due_date", ["sessionId", "dueDate"]),

  /** `Inflow`. Unverified rows are conditional cash, not collected cash. */
  inflows: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    inflowId: v.string(),
    title: v.string(),
    amountCents: v.number(),
    expectedOn: v.string(),
    receivedOn: v.optional(v.string()),
    verified: v.boolean(),
  }).index("by_session_and_date", ["sessionId", "expectedOn"]),

  /** One policy document per session. */
  policies: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    checkingFloorCents: v.number(),
    savingsFloorCents: v.number(),
    requireApprovalForEveryTransfer: v.boolean(),
    allowSales: v.boolean(),
    allowBorrowing: v.boolean(),
    protectRetirementAccounts: v.boolean(),
    paymentBufferDays: v.number(),
    notifyThresholdCents: v.number(),
  }).index("by_session", ["sessionId"]),

  /**
   * Ledger rows. The plan's collection list did not name this table; the
   * transaction contract needs a session-scoped home. Opening balances still
   * live on `accounts`.
   */
  transactions: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    transactionId: v.string(),
    bookedOn: v.string(),
    postedOn: v.optional(v.string()),
    eventPriority: v.number(),
    description: v.string(),
    kind: v.union(
      v.literal("transfer"),
      v.literal("card_payment"),
      v.literal("income"),
      v.literal("expense"),
      v.literal("adjustment"),
    ),
    legs: v.array(
      v.object({
        id: v.string(),
        accountId: v.string(),
        amountCents: v.number(),
        memo: v.string(),
      }),
    ),
    observation: provenance,
  }).index("by_session_and_date", ["sessionId", "bookedOn"]),

  /**
   * Educational facilities from the seed. They are not accounts and cannot
   * satisfy a due date. `eligibleForDueDateFeasibility` stays false.
   */
  hypotheticalFacilities: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    facilityId: v.string(),
    kind: v.union(v.literal("hypothetical_heloc"), v.literal("hypothetical_sbloc")),
    title: v.string(),
    disclosure: v.string(),
    eligibleForDueDateFeasibility: v.literal(false),
    scenarioOnly: v.literal(true),
  }).index("by_session", ["sessionId"]),

  /** `FundingPlan` stored after the Next handler runs the pure engine. */
  plans: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    planId: v.string(),
    version: v.number(),
    asOfDate: v.string(),
    obligationIds: v.array(v.string()),
    actions: v.array(fundingAction),
    status: v.union(
      v.literal("conditional"),
      v.literal("ready"),
      v.literal("infeasible"),
      v.literal("needs_approval"),
      v.literal("executed"),
    ),
    estimatedCostCents: v.union(v.number(), v.null()),
    costBreakdown: v.record(v.string(), v.number()),
    riskFlags: v.array(v.string()),
    explanationFacts: v.array(v.string()),
    assumptionIds: v.array(v.string()),
    forecastHash: v.string(),
    forecast: v.array(dailyForecast),
    createdAt: v.string(),
    contractSchemaVersion: v.string(),
    invalidated: v.boolean(),
    /** The scenario counter this plan was computed against. */
    snapshotVersion: v.number(),
    /** The plan the workspace shows. Other rows at this snapshot are candidates. */
    selected: v.boolean(),
  })
    .index("by_session_and_version", ["sessionId", "version"])
    .index("by_session_and_plan", ["sessionId", "planId"])
    .index("by_session_and_snapshot", ["sessionId", "snapshotVersion"]),

  /** Permissioned work. State changes only inside a mutation that also writes `auditEvents`. */
  workItems: defineTable({
    sessionId: v.string(),
    personaId: v.string(),
    workItemId: v.string(),
    planId: v.optional(v.string()),
    obligationIds: v.array(v.string()),
    state: workState,
    snapshotVersion: v.number(),
    idempotencyKey: v.optional(v.string()),
    /** Command that wrote `idempotencyKey`. A replay must repeat it. */
    lastCommand: v.optional(workCommand),
    /** Audit row written when `lastCommand` was accepted. */
    lastAuditEventId: v.optional(v.string()),
    title: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_session_and_state", ["sessionId", "state"])
    .index("by_session_and_idempotency_key", ["sessionId", "idempotencyKey"])
    .index("by_session_and_work_item", ["sessionId", "workItemId"]),

  /** Append-only. Denials are rows. Nothing in this table is deleted to undo a decision. */
  auditEvents: defineTable({
    sessionId: v.string(),
    auditEventId: v.string(),
    timestamp: v.string(),
    actor: v.union(
      v.literal("system"),
      v.literal("user"),
      v.literal("claude"),
      v.literal("creao"),
      v.literal("gateway"),
      v.literal("provider"),
    ),
    eventType: v.string(),
    workItemId: v.optional(v.string()),
    allowed: v.boolean(),
    reasonCode: v.string(),
    beforeHash: v.optional(v.string()),
    afterHash: v.optional(v.string()),
    delta: v.optional(v.any()),
    evidenceRefs: v.array(v.string()),
    providerRunId: v.optional(v.string()),
  })
    .index("by_session_and_timestamp", ["sessionId", "timestamp"])
    .index("by_session_and_work_item", ["sessionId", "workItemId"]),

  /** One outbound provider attempt. `completed` requires a real response. */
  providerRuns: defineTable({
    sessionId: v.string(),
    providerRunId: v.string(),
    provider: v.union(
      v.literal("claude"),
      v.literal("creao"),
      v.literal("nessie"),
      v.literal("crs"),
      v.literal("market"),
      v.literal("fhfa"),
      v.literal("auth0"),
    ),
    operation: v.string(),
    requestId: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
      v.literal("timed_out"),
    ),
    startedAt: v.string(),
    finishedAt: v.optional(v.string()),
    externalReference: v.optional(v.string()),
    errorCode: v.optional(v.string()),
  })
    .index("by_session_and_provider", ["sessionId", "provider"])
    .index("by_session_and_run", ["sessionId", "providerRunId"]),

  /** Injected demo events. Each one bumps `snapshotVersion` and invalidates plans. */
  scenarioEvents: defineTable({
    sessionId: v.string(),
    eventId: v.string(),
    event: v.union(
      v.literal("payroll_delayed"),
      v.literal("emergency_expense"),
      v.literal("reject_transfer"),
      v.literal("market_drop_25pct"),
    ),
    snapshotVersion: v.number(),
    insertedAt: v.string(),
  }).index("by_session", ["sessionId"]),

  /** History of snapshot counters. The current value also lives on `demoSessions`. */
  snapshotVersions: defineTable({
    sessionId: v.string(),
    version: v.number(),
    forecastHash: v.optional(v.string()),
    reason: v.string(),
    createdAt: v.string(),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_and_version", ["sessionId", "version"]),

  /**
   * Confirmed asset restrictions. `policyId` is the contract id.
   * Soft delete sets `enabled` false and `deletedAt`. Rows are not removed
   * except when the whole session is reset back to the seed.
   */
  assetPolicies: defineTable({
    sessionId: v.string(),
    policyId: v.string(),
    scope: v.union(v.literal("all_accounts"), v.literal("account"), v.literal("holding")),
    accountId: v.optional(v.string()),
    holdingId: v.optional(v.string()),
    instrumentKey: v.string(),
    instrumentKind: v.union(
      v.literal("stock"),
      v.literal("etf"),
      v.literal("bond"),
      v.literal("crypto"),
    ),
    rule: v.union(
      v.literal("never_sell"),
      v.literal("avoid_selling"),
      v.literal("approval_required"),
      v.literal("min_units_held"),
    ),
    minUnitsHeld: v.optional(v.string()),
    collateralDisposition: v.union(v.literal("exclude"), v.literal("separate_approval_required")),
    enabled: v.boolean(),
    createdBy: v.literal("user"),
    confirmedAt: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
    version: v.number(),
    sourceDraftId: v.optional(v.string()),
    deletedAt: v.optional(v.string()),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_and_policy", ["sessionId", "policyId"])
    .index("by_session_and_instrument", ["sessionId", "instrumentKey"])
    .index("by_session_and_holding", ["sessionId", "holdingId"]),

  /** Unconfirmed proposals. Confirming one is what writes `assetPolicies`. */
  assetPolicyDrafts: defineTable({
    sessionId: v.string(),
    draftId: v.string(),
    intent: v.union(v.literal("create"), v.literal("update"), v.literal("disable")),
    proposedPolicy: v.any(),
    matchedHoldingIds: v.array(v.string()),
    exactUserText: v.string(),
    status: v.union(
      v.literal("awaiting_confirmation"),
      v.literal("confirmed"),
      v.literal("discarded"),
      v.literal("expired"),
    ),
    basedOnSnapshotVersion: v.number(),
    expiresAt: v.string(),
    createdAt: v.string(),
    targetPolicyId: v.optional(v.string()),
    confirmedPolicyId: v.optional(v.string()),
    confirmAuditEventId: v.optional(v.string()),
    confirmSnapshotVersion: v.optional(v.number()),
    confirmInvalidatedPlanIds: v.optional(v.array(v.string())),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_and_draft", ["sessionId", "draftId"]),

  /**
   * Parsed CREAO proposal for one recovery run.
   * `result.text` is not stored. A live `completed` row is not replaced.
   */
  recoveryResults: defineTable({
    sessionId: v.string(),
    recoveryRunId: v.string(),
    providerRunId: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("completed"),
      v.literal("failed"),
      v.literal("timed_out"),
    ),
    provenance: v.union(v.literal("live"), v.literal("fixture")),
    externalReference: v.optional(v.string()),
    analysis: v.optional(v.string()),
    evidenceRefs: v.array(v.string()),
    failureCause: v.optional(v.string()),
    comparison: v.optional(v.string()),
    proposal: v.optional(v.string()),
    evidence: v.optional(v.array(v.string())),
    nextQuestion: v.optional(v.string()),
    proposedCandidateId: v.optional(v.string()),
    recommendedCandidateId: v.optional(v.string()),
    recommendationSource: v.optional(v.union(v.literal("engine"), v.literal("creao"))),
    warnings: v.optional(v.array(v.string())),
    fallbackReason: v.optional(v.string()),
    updatedAt: v.string(),
  }).index("by_session_and_recovery", ["sessionId", "recoveryRunId"]),

  /**
   * Single-use extension pairing code. `codeHash` is SHA-256 of the compact
   * code. The code itself is not stored. Lookup by hash is the exception to
   * session-first indexes: the extension does not know the session id.
   */
  extensionPairingCodes: defineTable({
    sessionId: v.string(),
    codeHash: v.string(),
    personaId: v.union(v.literal("alex"), v.literal("jordan")),
    createdAt: v.string(),
    createdAtMs: v.number(),
    expiresAt: v.string(),
    consumedAt: v.optional(v.string()),
  })
    .index("by_session", ["sessionId"])
    .index("by_code_hash", ["codeHash"]),

  /**
   * Read-only purchase-impact capability. `tokenHash` is SHA-256 of the bearer
   * token. The token is not stored. `scope` is fixed. Revocation sets `revokedAt`.
   */
  extensionCapabilities: defineTable({
    sessionId: v.string(),
    tokenHash: v.string(),
    personaId: v.union(v.literal("alex"), v.literal("jordan")),
    scope: v.literal("purchase_impact"),
    extensionOrigin: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
    revokedAt: v.optional(v.string()),
  })
    .index("by_session", ["sessionId"])
    .index("by_token_hash", ["tokenHash"]),

  /**
   * Pairing-attempt counter. `sessionId` is a rate bucket, not a demo session,
   * because a wrong code is not tied to a workspace yet.
   */
  extensionRateHits: defineTable({
    sessionId: v.string(),
    createdAtMs: v.number(),
  }).index("by_session", ["sessionId"]),
});
