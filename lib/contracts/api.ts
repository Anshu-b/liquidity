/**
 * @module
 * HTTP payloads for the Next.js route handlers Agent E will implement.
 *
 * No route is registered in the scaffold. These schemas are the wire contract
 * so handlers and the UI client cannot drift. Dates are ISO strings. Money is
 * integer cents. Every success and error body carries `requestId`.
 *
 * Mutating requests include `expectedSnapshotVersion`. The server rejects the
 * write with `STALE_VERSION` when it does not equal the session's current
 * version, except when an idempotency key replays an already-finished action.
 * The actor on `/api/actions` comes from the session, not from this body.
 */
import { z } from "zod";
import {
  demoPersonaIdSchema,
  horizonDaysSchema,
  providerConnectionStatusSchema,
  publicActionNameSchema,
  responseProvenanceSchema,
  scenarioEventSchema,
  workStateSchema,
} from "@/lib/contracts/enums";
import { isoDateSchema } from "@/lib/contracts/dates";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";
import { financialAccountSchema, holdingSchema, propertySchema } from "@/lib/contracts/accounts";
import { transactionSchema } from "@/lib/contracts/transactions";
import { inflowSchema, obligationSchema, policySchema } from "@/lib/contracts/obligations";
import {
  dailyForecastSchema,
  excludedInstrumentSchema,
  fundingPlanSchema,
  hypotheticalFacilitySchema,
} from "@/lib/contracts/funding";
import { workItemSchema } from "@/lib/contracts/work";
import { auditEventSchema } from "@/lib/contracts/audit";
import {
  providerHealthSchema,
  recommendationSourceSchema,
  refineRecoveryRecommendation,
} from "@/lib/contracts/providers";
import { assetPolicyDraftResponseSchema, assetPolicySchema } from "@/lib/contracts/assetPolicies";
import { strategyComparisonSchema } from "@/lib/contracts/explainability";

const requestIdSchema = z.string().min(8).max(200);
const snapshotVersionSchema = z.number().int().nonnegative();

/**
 * Persona summary returned inside a workspace snapshot.
 * This is display metadata, not a second copy of the balances.
 */
export const personaSummarySchema = z
  .object({
    id: demoPersonaIdSchema,
    displayName: z.string().min(1),
    scenarioLabel: z.string().min(1),
    asOfDate: isoDateSchema,
    /** True for every public demo. The UI must keep the fictional label visible. */
    fictional: z.literal(true),
  })
  .strict();

/** See `personaSummarySchema`. */
export type PersonaSummary = z.infer<typeof personaSummarySchema>;

/** `POST /api/session`. Unknown persona ids, including `T01`, fail validation. */
export const createSessionRequestSchema = z
  .object({
    personaId: demoPersonaIdSchema,
    /** When true, the caller must already hold the session being replaced. */
    reset: z.boolean().optional(),
  })
  .strict();

/** See `createSessionRequestSchema`. */
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

/** Success body for `POST /api/session`. The raw session secret is set as an HttpOnly cookie, not here. */
export const createSessionResponseSchema = z
  .object({
    sessionId: idSchema,
    personaId: demoPersonaIdSchema,
    snapshotVersion: snapshotVersionSchema,
    requestId: requestIdSchema,
  })
  .strict();

/** See `createSessionResponseSchema`. */
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;

/** Success body for `GET /api/session`. Expired or missing cookies are 401, not an empty object. */
export const readSessionResponseSchema = z
  .object({
    sessionId: idSchema,
    personaId: demoPersonaIdSchema,
    expiresAt: z.string().datetime({ offset: true }),
    requestId: requestIdSchema,
  })
  .strict();

/** See `readSessionResponseSchema`. */
export type ReadSessionResponse = z.infer<typeof readSessionResponseSchema>;

/**
 * Success body for `GET /api/workspace`.
 * Every collection is already limited to the caller's session. The handler
 * must not accept a persona id from the query string.
 */
export const workspaceSnapshotSchema = z
  .object({
    persona: personaSummarySchema,
    accounts: z.array(financialAccountSchema),
    holdings: z.array(holdingSchema),
    properties: z.array(propertySchema),
    obligations: z.array(obligationSchema),
    inflows: z.array(inflowSchema),
    policies: policySchema,
    transactions: z.array(transactionSchema),
    hypotheticalFacilities: z.array(hypotheticalFacilitySchema),
    forecast: z.array(dailyForecastSchema),
    currentPlan: fundingPlanSchema.nullable(),
    workItems: z.array(workItemSchema),
    auditEvents: z.array(auditEventSchema),
    snapshotVersion: snapshotVersionSchema,
    providerStatuses: z.array(providerHealthSchema),
    /**
     * Confirmed asset restrictions for this session. Omitted by handlers that
     * predate guardrails. An empty array means no restrictions are saved.
     */
    assetPolicies: z.array(assetPolicySchema).optional(),
    requestId: requestIdSchema,
  })
  .strict();

/** See `workspaceSnapshotSchema`. */
export type WorkspaceSnapshot = z.infer<typeof workspaceSnapshotSchema>;

/** `POST /api/scenarios`. Appends one known event and invalidates plans built on the previous hash. */
export const injectScenarioRequestSchema = z
  .object({
    event: scenarioEventSchema,
    expectedSnapshotVersion: snapshotVersionSchema,
  })
  .strict();

/** See `injectScenarioRequestSchema`. */
export type InjectScenarioRequest = z.infer<typeof injectScenarioRequestSchema>;

/** Success body for `POST /api/scenarios`. */
export const injectScenarioResponseSchema = z
  .object({
    snapshotVersion: snapshotVersionSchema,
    insertedEventId: idSchema,
    invalidatedPlanIds: z.array(idSchema),
    requestId: requestIdSchema,
  })
  .strict();

/** See `injectScenarioResponseSchema`. */
export type InjectScenarioResponse = z.infer<typeof injectScenarioResponseSchema>;

/**
 * Optional knobs for `POST /api/plan`.
 * Amounts are cents. Dates are scenario dates. Floors replace the stored policy
 * for this calculation only; they do not silently rewrite the saved policy.
 */
export const planOverrideSchema = z
  .object({
    purchaseAmountCents: centsSchema.optional(),
    purchaseDueOn: isoDateSchema.optional(),
    repaymentMonths: z.number().int().positive().max(600).optional(),
    checkingFloorCents: centsSchema.optional(),
    savingsFloorCents: centsSchema.optional(),
  })
  .strict();

/** See `planOverrideSchema`. */
export type PlanOverride = z.infer<typeof planOverrideSchema>;

/**
 * `POST /api/plan`. Computes or recomputes. It does not move money and does not
 * mark a work item `POSTED`.
 */
export const createPlanRequestSchema = z
  .object({
    obligationIds: z.array(idSchema).min(1),
    horizonDays: horizonDaysSchema,
    expectedSnapshotVersion: snapshotVersionSchema,
    override: planOverrideSchema.optional(),
  })
  .strict();

/** See `createPlanRequestSchema`. */
export type CreatePlanRequest = z.infer<typeof createPlanRequestSchema>;

/** Success body for `POST /api/plan`. */
export const createPlanResponseSchema = z
  .object({
    snapshotVersion: snapshotVersionSchema,
    plan: fundingPlanSchema,
    candidates: z.array(fundingPlanSchema),
    forecast: z.array(dailyForecastSchema),
    excludedInstruments: z.array(excludedInstrumentSchema),
    /**
     * Ranked and rejected candidates. Omitted by a handler that has not
     * attached an evaluation. When present, dollar fields match the plans.
     */
    comparison: strategyComparisonSchema.optional(),
    requestId: requestIdSchema,
  })
  .strict();

/** See `createPlanResponseSchema`. */
export type CreatePlanResponse = z.infer<typeof createPlanResponseSchema>;

/**
 * `POST /api/actions`.
 * `execute` is accepted by the schema so the handler can return 403 for a
 * browser-origin call. The gateway performs execution on a server path that
 * does not trust this field as permission.
 */
export const workActionRequestSchema = z
  .object({
    workItemId: idSchema,
    action: publicActionNameSchema,
    expectedSnapshotVersion: snapshotVersionSchema,
    idempotencyKey: z.string().min(8).max(200),
    reason: z.string().min(1).max(500).optional(),
  })
  .strict();

/** See `workActionRequestSchema`. */
export type WorkActionRequest = z.infer<typeof workActionRequestSchema>;

/** Success body for `POST /api/actions`. */
export const workActionResponseSchema = z
  .object({
    workItemId: idSchema,
    state: workStateSchema,
    auditEventId: idSchema,
    providerRunId: idSchema.optional(),
    requestId: requestIdSchema,
  })
  .strict();

/** See `workActionResponseSchema`. */
export type WorkActionResponse = z.infer<typeof workActionResponseSchema>;

/** `POST /api/assistant`. Explanation only. No tool on this route can execute. */
export const assistantRequestSchema = z
  .object({
    message: z.string().min(1).max(4_000),
    planId: idSchema.optional(),
    expectedSnapshotVersion: snapshotVersionSchema,
  })
  .strict();

/** See `assistantRequestSchema`. */
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

/** Success body for `POST /api/assistant`. */
export const assistantResponseSchema = z
  .object({
    answer: z.string(),
    evidenceRefs: z.array(z.string()),
    modelStatus: z.enum(["completed", "unavailable", "timed_out"]),
    requestId: requestIdSchema,
    /** Copied from the adapter. Absent only on a handler that has not been wired yet. */
    provenance: responseProvenanceSchema.optional(),
    fallbackReason: z.string().min(1).optional(),
    /**
     * Present only when the message proposed a restriction. Nothing is saved
     * until `POST /api/policies` confirms `draftId`.
     */
    policyDraft: assetPolicyDraftResponseSchema.optional(),
  })
  .strict();

/** See `assistantResponseSchema`. */
export type AssistantResponse = z.infer<typeof assistantResponseSchema>;

/** `POST /api/recovery`. Starts an asynchronous CREAO run when that adapter is configured. */
export const startRecoveryRequestSchema = z
  .object({
    workItemId: idSchema,
    expectedSnapshotVersion: snapshotVersionSchema,
  })
  .strict();

/** See `startRecoveryRequestSchema`. */
export type StartRecoveryRequest = z.infer<typeof startRecoveryRequestSchema>;

/** Success body for `POST /api/recovery`. `failed` means the call was not accepted, not that a plan posted. */
export const startRecoveryResponseSchema = z
  .object({
    recoveryRunId: idSchema,
    providerStatus: z.enum(["pending", "failed"]),
    requestId: requestIdSchema,
    provenance: responseProvenanceSchema.optional(),
    fallbackReason: z.string().min(1).optional(),
  })
  .strict();

/** See `startRecoveryResponseSchema`. */
export type StartRecoveryResponse = z.infer<typeof startRecoveryResponseSchema>;

/** Query string for `GET /api/recovery`. The session cookie selects the owner. */
export const recoveryStatusQuerySchema = z
  .object({
    recoveryRunId: idSchema,
  })
  .strict();

/** See `recoveryStatusQuerySchema`. */
export type RecoveryStatusQuery = z.infer<typeof recoveryStatusQuerySchema>;

/**
 * Success body for `GET /api/recovery`.
 * `analysis` is stored for display. It is not applied to balances unless the
 * deterministic engine recomputes a candidate and the user approves it.
 */
export const recoveryStatusResponseSchema = z
  .object({
    recoveryRunId: idSchema,
    status: z.enum(["pending", "running", "completed", "failed", "timed_out"]),
    analysis: z.string().optional(),
    /** Recovery Investigator field. Omitted until a proposal is parsed. */
    failureCause: z.string().min(1).optional(),
    /** Recovery Investigator field. Omitted until a proposal is parsed. */
    comparison: z.string().min(1).optional(),
    /** Recovery Investigator field. It does not mean a transfer posted. */
    proposal: z.string().min(1).optional(),
    /** Recovery Investigator evidence. `evidenceRefs` repeats the same strings. */
    evidence: z.array(z.string().min(1)).optional(),
    /** Recovery Investigator field. Omitted until a proposal is parsed. */
    nextQuestion: z.string().min(1).optional(),
    /** CREAO's approved id. Absent when CREAO sent null or an id that was dropped. */
    proposedCandidateId: idSchema.optional(),
    /**
     * Id the panel shows. The engine's top approved candidate when CREAO did not
     * name one. Never copied into `proposedCandidateId`.
     */
    recommendedCandidateId: idSchema.optional(),
    /** `creao` or `engine`. Set only together with `recommendedCandidateId`. */
    recommendationSource: recommendationSourceSchema.optional(),
    /** Set when a returned candidate id was dropped because it was not approved. */
    warnings: z.array(z.string().min(1)).max(8).optional(),
    evidenceRefs: z.array(z.string()),
    requestId: requestIdSchema,
    provenance: responseProvenanceSchema.optional(),
    fallbackReason: z.string().min(1).optional(),
  })
  .strict()
  .superRefine(refineRecoveryRecommendation);

/** See `recoveryStatusResponseSchema`. */
export type RecoveryStatusResponse = z.infer<typeof recoveryStatusResponseSchema>;

/**
 * Parsed CREAO proposal stored for a later read.
 * `result.text` is not a field. A live `completed` row is not replaced by a fixture.
 */
export const storedRecoveryResultSchema = z
  .object({
    recoveryRunId: idSchema,
    providerRunId: idSchema,
    status: z.enum(["pending", "running", "completed", "failed", "timed_out"]),
    provenance: responseProvenanceSchema,
    externalReference: z.string().min(1).optional(),
    analysis: z.string().optional(),
    evidenceRefs: z.array(z.string()),
    failureCause: z.string().min(1).optional(),
    comparison: z.string().min(1).optional(),
    proposal: z.string().min(1).optional(),
    evidence: z.array(z.string().min(1)).optional(),
    nextQuestion: z.string().min(1).optional(),
    proposedCandidateId: idSchema.optional(),
    /** App-side id to show. `engine` is not CREAO's `proposedCandidateId`. */
    recommendedCandidateId: idSchema.optional(),
    /** `creao` when the recommended id is CREAO's. `engine` when the app filled it. */
    recommendationSource: recommendationSourceSchema.optional(),
    warnings: z.array(z.string().min(1)).max(8).optional(),
    fallbackReason: z.string().min(1).optional(),
  })
  .strict()
  .superRefine(refineRecoveryRecommendation);

/** See `storedRecoveryResultSchema`. */
export type StoredRecoveryResult = z.infer<typeof storedRecoveryResultSchema>;

/** One row of `GET /api/providers/status`. No secret material. */
export const providerStatusRowSchema = z
  .object({
    name: z.string().min(1),
    status: providerConnectionStatusSchema,
    lastVerifiedAt: z.string().datetime({ offset: true }).optional(),
    purpose: z.string().min(1),
    provenance: responseProvenanceSchema.optional(),
    fallbackReason: z.string().min(1).optional(),
  })
  .strict();

/** See `providerStatusRowSchema`. */
export type ProviderStatusRow = z.infer<typeof providerStatusRowSchema>;

/** Success body for `GET /api/providers/status`. */
export const providerStatusResponseSchema = z
  .object({
    providers: z.array(providerStatusRowSchema),
    requestId: requestIdSchema,
  })
  .strict();

/** See `providerStatusResponseSchema`. */
export type ProviderStatusResponse = z.infer<typeof providerStatusResponseSchema>;
