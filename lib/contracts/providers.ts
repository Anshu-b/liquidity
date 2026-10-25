/**
 * @module
 * Provider adapter interfaces and the payloads that cross those boundaries.
 *
 * Implementations live in `lib/providers` and `lib/agents` (Agent D). This file
 * is only the contract. `liveCallVerified` is true only after an authenticated
 * call in this process. A configured key may still report `status: "connected"`
 * before that call. Provenance stays `fixture` until the call succeeds.
 *
 * Time budgets below are the plan's limits. Adapters may fail faster. They may
 * not raise these ceilings without a contract change.
 */
import { z } from "zod";
import {
  providerConnectionStatusSchema,
  providerNameSchema,
  responseProvenanceSchema,
} from "@/lib/contracts/enums";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";

/** Read-only tools Claude may call. There is no execution tool in this list. */
export const CLAUDE_READ_ONLY_TOOLS = [
  "get_financial_snapshot",
  "get_due_obligations",
  "get_plan_candidates",
  "get_plan_audit",
  "explain_cost_breakdown",
] as const;

/** Maximum tool rounds on one Claude request. */
export const CLAUDE_MAX_TOOL_CALLS = 8;

/** Foreground budget for a Claude explanation, in milliseconds. */
export const CLAUDE_USER_VISIBLE_TIMEOUT_MS = 12_000;

/**
 * Delay between CREAO status polls when the last response was not HTTP 429, in milliseconds.
 * The background loop and the demo client both wait this long.
 */
export const CREAO_POLL_INTERVAL_MS = 4_500;

/**
 * Cap on the delay between CREAO status polls, in milliseconds.
 * A 429 doubles {@link CREAO_POLL_INTERVAL_MS} until it reaches this cap.
 */
export const CREAO_POLL_CAP_MS = 20_000;

/** Background budget for one CREAO recovery run, in milliseconds. The UI must not freeze for this long. */
export const CREAO_BACKGROUND_BUDGET_MS = 45_000;

/** Per-attempt timeout for a Nessie call, in milliseconds. Uncertain writes are not blindly retried. */
export const NESSIE_ATTEMPT_TIMEOUT_MS = 6_000;

/**
 * Result of `healthCheck`.
 * `liveCallVerified` is true only after an authenticated call in this process.
 * Seed data leaves it false.
 */
export const providerHealthSchema = z
  .object({
    name: providerNameSchema,
    status: providerConnectionStatusSchema,
    lastVerifiedAt: z.string().datetime({ offset: true }).optional(),
    /** One sentence describing what this provider is allowed to do in Liquidity. */
    purpose: z.string().min(1),
    liveCallVerified: z.boolean(),
    /**
     * `live` only after this process made a sponsor call. `fixture` is the offline
     * path. Omitted by stored rows that predate the field; adapters always set it.
     */
    provenance: responseProvenanceSchema.optional(),
    /** Why a fixture or unverified result was returned. Never a secret or a raw body. */
    fallbackReason: z.string().min(1).optional(),
  })
  .strict();

/** See `providerHealthSchema`. */
export type ProviderHealth = z.infer<typeof providerHealthSchema>;

/**
 * Static capabilities of an adapter. `enabled` is false when credentials are
 * missing. Operations are named strings; they are not a license to invent calls.
 */
export interface ProviderCapabilities {
  provider: z.infer<typeof providerNameSchema>;
  operations: readonly string[];
  enabled: boolean;
}

/**
 * Common surface every adapter implements.
 * `healthCheck` may perform a minimal authenticated call when credentials exist.
 * In the scaffold no adapter is constructed, so this interface is not implemented.
 */
export interface ProviderAdapter {
  healthCheck(): Promise<ProviderHealth>;
  getCapabilities(): ProviderCapabilities;
}

/** Input to a Claude explanation. The adapter has no execution callback. */
export const claudeExplainRequestSchema = z
  .object({
    message: z.string().min(1).max(4_000),
    planId: idSchema.optional(),
    evidenceRefs: z.array(z.string()),
  })
  .strict();

/** See `claudeExplainRequestSchema`. */
export type ClaudeExplainRequest = z.infer<typeof claudeExplainRequestSchema>;

/**
 * Claude's reply. `modelStatus` is `unavailable` when the key is missing and
 * `timed_out` when the foreground budget elapses. Neither status is a plan.
 */
export const claudeExplainResultSchema = z
  .object({
    answer: z.string(),
    evidenceRefs: z.array(z.string()),
    modelStatus: z.enum(["completed", "unavailable", "timed_out"]),
    requestId: z.string().min(1),
    /** `live` only when the answer text came from the Messages API and passed the citation check. */
    provenance: responseProvenanceSchema,
    /** Set when the answer is the deterministic template instead of model text. */
    fallbackReason: z.string().min(1).optional(),
  })
  .strict();

/** See `claudeExplainResultSchema`. */
export type ClaudeExplainResult = z.infer<typeof claudeExplainResultSchema>;

/** Claude adapter. Explanations only. */
export interface ClaudeAdapter extends ProviderAdapter {
  explain(input: ClaudeExplainRequest): Promise<ClaudeExplainResult>;
}

/**
 * Minimized incident packet sent to the CREAO Recovery Investigator.
 * It is not the full workspace and it does not include bank identifiers or secrets.
 */
export const creaoIncidentPacketSchema = z
  .object({
    workItemId: idSchema,
    snapshotVersion: z.number().int().nonnegative(),
    beforePlanSummary: z.string(),
    afterPlanSummary: z.string(),
    infeasibilityReasons: z.array(z.string()),
    approvedCandidateIds: z.array(idSchema),
    allowedActions: z.array(z.string()),
  })
  .strict();

/** See `creaoIncidentPacketSchema`. */
export type CreaoIncidentPacket = z.infer<typeof creaoIncidentPacketSchema>;

/** Who chose `recommendedCandidateId`. `engine` is never CREAO's proposal. */
export const recommendationSourceSchema = z.enum(["engine", "creao"]);

/** See `recommendationSourceSchema`. */
export type RecommendationSource = z.infer<typeof recommendationSourceSchema>;

/**
 * Checks that a recovery recommendation is labeled as CREAO's or the engine's.
 *
 * @param value - Optional CREAO id, the id to show, and the source of that id.
 * @param context - Zod issue sink.
 * @returns Nothing. Adds an issue when the source and id are split, when
 *   `creao` does not match `proposedCandidateId`, or when `engine` is also
 *   stored as CREAO's id.
 * Side effects: none.
 */
export function refineRecoveryRecommendation(
  value: {
    proposedCandidateId?: string;
    recommendedCandidateId?: string;
    recommendationSource?: RecommendationSource;
  },
  context: z.RefinementCtx,
): void {
  const source = value.recommendationSource;
  const recommended = value.recommendedCandidateId;
  if ((source === undefined) !== (recommended === undefined)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "recommendedCandidateId and recommendationSource are set together",
      path: ["recommendationSource"],
    });
  }
  if (source === "creao" && recommended !== value.proposedCandidateId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "a CREAO pick uses the same id as proposedCandidateId",
      path: ["recommendedCandidateId"],
    });
  }
  if (source === "engine" && value.proposedCandidateId !== undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "an engine pick is not stored as proposedCandidateId",
      path: ["proposedCandidateId"],
    });
  }
}

/**
 * Handle for an asynchronous CREAO run.
 * `completed` is valid only when the provider returned a real result and the
 * incident `snapshotVersion` still matches the session.
 */
export const creaoRunHandleSchema = z
  .object({
    recoveryRunId: idSchema,
    providerStatus: z.enum(["pending", "running", "completed", "failed", "timed_out"]),
    externalReference: z.string().min(1).optional(),
    analysis: z.string().optional(),
    /** Why the plan no longer works. Copied from the Recovery Investigator JSON. */
    failureCause: z.string().min(1).optional(),
    /** Comparison of the allowed actions. This is not a new funding plan. */
    comparison: z.string().min(1).optional(),
    /** Recovery to consider. It does not mean money moved. */
    proposal: z.string().min(1).optional(),
    /**
     * Evidence strings from the proposal. `evidenceRefs` repeats them so older
     * clients keep a list. Omitted until a proposal has been parsed.
     */
    evidence: z.array(z.string().min(1)).optional(),
    /** One question for the user. */
    nextQuestion: z.string().min(1).optional(),
    /** CREAO's id when it is one of `approvedCandidateIds`. Never an engine default. */
    proposedCandidateId: idSchema.optional(),
    /**
     * Id to show beside the proposal. Matches `proposedCandidateId` when CREAO
     * named an approved candidate. Otherwise the first approved id from the engine.
     */
    recommendedCandidateId: idSchema.optional(),
    /**
     * `creao` when the recommended id is CREAO's. `engine` when the app filled
     * it because CREAO's id was null or dropped. Omitted together with the id.
     */
    recommendationSource: recommendationSourceSchema.optional(),
    /** Safe warnings, such as a candidate id that was dropped. Never a secret. */
    warnings: z.array(z.string().min(1)).max(8).optional(),
    evidenceRefs: z.array(z.string()),
    /**
     * `completed` together with `provenance: "fixture"` is invalid: a fixture is
     * not a finished sponsor run. Callers reject that pair.
     */
    provenance: responseProvenanceSchema,
    fallbackReason: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((handle, context) => {
    if (handle.providerStatus === "completed" && handle.provenance === "fixture") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "a fixture CREAO handle cannot be completed; that status is a sponsor result",
        path: ["providerStatus"],
      });
    }
    refineRecoveryRecommendation(handle, context);
  });

/** See `creaoRunHandleSchema`. */
export type CreaoRunHandle = z.infer<typeof creaoRunHandleSchema>;

/** CREAO adapter. It proposes recovery and does not write financial state. */
export interface CreaoAdapter extends ProviderAdapter {
  startRecovery(packet: CreaoIncidentPacket): Promise<CreaoRunHandle>;
  /**
   * Polls one run.
   *
   * @param recoveryRunId - Local id from `startRecovery`. Not the CREAO URL id.
   * @param externalReference - CREAO's run id when the caller stored it. The status
   *   request uses this id. A synthetic `creao-<localId>` path is never requested.
   *   Omit it when this process still has the run cached.
   * @returns The handle. A settled cache is returned without a network call.
   *   An HTTP failure becomes a live or fixture handle and is not thrown.
   */
  getRecovery(recoveryRunId: string, externalReference?: string): Promise<CreaoRunHandle>;
}

/** A balance read from the Nessie sandbox. Cents, not the provider's dollar float, after explicit conversion. */
export const nessieAccountSnapshotSchema = z
  .object({
    providerAccountId: z.string().min(1),
    balanceCents: centsSchema,
    observedAt: z.string().datetime({ offset: true }),
    /** `fixture` means `providerAccountId` is not a Nessie sandbox id. */
    provenance: responseProvenanceSchema,
    fallbackReason: z.string().min(1).optional(),
  })
  .strict();

/** See `nessieAccountSnapshotSchema`. */
export type NessieAccountSnapshot = z.infer<typeof nessieAccountSnapshotSchema>;

/**
 * A sandbox transfer. `idempotencyKey` is required so a timeout is not retried blindly.
 * The adapter queries the provider for an existing reference before a second write.
 */
export const nessieTransferRequestSchema = z
  .object({
    fromProviderAccountId: z.string().min(1),
    toProviderAccountId: z.string().min(1),
    amountCents: centsSchema,
    idempotencyKey: z.string().min(1),
    description: z.string().min(1),
  })
  .strict();

/** See `nessieTransferRequestSchema`. */
export type NessieTransferRequest = z.infer<typeof nessieTransferRequestSchema>;

/**
 * Outcome of a Nessie transfer.
 * `unknown` means the write may have happened and the response was lost.
 * Callers must not show "payment completed" for `unknown`, `pending`, or `failed`.
 */
export const nessieTransferResultSchema = z
  .object({
    status: z.enum(["posted", "pending", "unknown", "failed"]),
    providerReference: z.string().min(1).optional(),
    readBack: z.array(nessieAccountSnapshotSchema).optional(),
    /** A fixture result never uses `posted`. `unknown` is not a completed payment. */
    provenance: responseProvenanceSchema,
    fallbackReason: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((result, context) => {
    if (result.provenance === "fixture" && result.status === "posted") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "a fixture transfer cannot be posted; that status needs a sponsor acknowledgement",
        path: ["status"],
      });
    }
  });

/** See `nessieTransferResultSchema`. */
export type NessieTransferResult = z.infer<typeof nessieTransferResultSchema>;

/** Nessie sandbox adapter. Reads and transfers against test accounts only. */
export interface NessieAdapter extends ProviderAdapter {
  listAccounts(): Promise<NessieAccountSnapshot[]>;
  getAccount(providerAccountId: string): Promise<NessieAccountSnapshot>;
  transfer(request: NessieTransferRequest): Promise<NessieTransferResult>;
}

/**
 * Fields copied from an authorized CRS test report.
 * Only include a field the provider actually returned. Do not invent a score.
 * `testIdentityKey` selects a sponsor-provided fixture. It is never a real SSN.
 */
export const crsCreditSnapshotSchema = z
  .object({
    score: z.number().int().optional(),
    scoreRange: z.string().min(1).optional(),
    observedAt: z.string().datetime({ offset: true }),
    providerReference: z.string().min(1).optional(),
  })
  .strict();

/** See `crsCreditSnapshotSchema`. */
export type CrsCreditSnapshot = z.infer<typeof crsCreditSnapshotSchema>;

/** Optional CRS adapter. Absent credentials mean the adapter is not constructed. */
export interface CrsAdapter extends ProviderAdapter {
  readAuthorizedTestReport(testIdentityKey: string): Promise<CrsCreditSnapshot>;
}

/** A price observation. `public_market_data` is legal only when `observedAt` came from a real fetch. */
export const marketPriceSchema = z
  .object({
    symbol: z.string().min(1),
    unitPriceCents: centsSchema,
    observedAt: z.string().datetime({ offset: true }),
    verification: z.enum(["confirmed", "stale", "estimated"]),
  })
  .strict();

/** See `marketPriceSchema`. */
export type MarketPrice = z.infer<typeof marketPriceSchema>;

/** Optional market-data adapter. The demo seeds scenario marks and does not require this. */
export interface MarketPricesAdapter extends ProviderAdapter {
  getPrices(symbols: readonly string[]): Promise<MarketPrice[]>;
}

/** One point of an FHFA (or other) house-price index series that was actually downloaded. */
export const fhfaIndexPointSchema = z
  .object({
    seriesId: z.string().min(1),
    /** Period label as published, for example `2020-Q1`. Not coerced into a scenario due date. */
    period: z.string().min(1),
    indexValue: z.number().finite().positive(),
    observedAt: z.string().datetime({ offset: true }),
  })
  .strict();

/** See `fhfaIndexPointSchema`. */
export type FhfaIndexPoint = z.infer<typeof fhfaIndexPointSchema>;

/** Optional index adapter. No series file is shipped in the scaffold. */
export interface FhfaAdapter extends ProviderAdapter {
  getSeries(seriesId: string): Promise<FhfaIndexPoint[]>;
}
