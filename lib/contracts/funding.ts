/**
 * @module
 * Funding actions, plans, forecasts, and the ranking rule.
 *
 * The finance engine produces these values. This module only defines them.
 * A plan with `scenarioOnly: true` on an action, or a hypothetical facility,
 * must not be executed and must not be described as available credit.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { fundingKindSchema, planStatusSchema } from "@/lib/contracts/enums";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";
import { CONTRACT_SCHEMA_VERSION } from "@/lib/contracts/version";

/**
 * Ranking applied to enumerated feasible candidates, in order.
 * This is the best candidate among those enumerated, not a claim of global optimality.
 */
export const FUNDING_RANKING_POLICY = [
  "full coverage is required",
  "no policy violations",
  "lowest explicitly modeled cash cost in cents",
  "lowest risk category",
  "fewest actions",
  "stable lexical candidate id",
] as const;

/**
 * One movement inside a plan: a transfer, a simulated sale, or a draw.
 * `amountCents` is always positive; the kind says what happens.
 * `scenarioOnly` is true for hypothetical financing and for any action that
 * must not be sent to a provider. `approvalRequired` is true whenever the
 * policy says a human must accept the movement before execution.
 */
export const fundingActionSchema = z
  .object({
    id: idSchema,
    kind: fundingKindSchema,
    sourceId: idSchema,
    destinationId: idSchema.optional(),
    amountCents: centsSchema,
    effectiveOn: isoDateSchema,
    expectedSettlementOn: isoDateSchema,
    approvalRequired: z.boolean(),
    /** Set when the action draws a named credit facility. */
    facilityId: idSchema.optional(),
    scenarioOnly: z.boolean(),
  })
  .strict();

/** See `fundingActionSchema`. */
export type FundingAction = z.infer<typeof fundingActionSchema>;

/**
 * A versioned answer to "how should this persona fund these obligations?"
 * `estimatedCostCents` is the modeled incremental cash cost, or null when the
 * plan is infeasible and no single cost should be shown as if it worked.
 * `costBreakdown` values are cents. Keys are engine-defined component names
 * such as interest, fees, forgone yield, or illustrative tax. They are not dollars.
 * `forecastHash` identifies the snapshot the plan was computed from. A later
 * event that changes the hash invalidates the plan.
 */
export const fundingPlanSchema = z
  .object({
    id: idSchema,
    personaId: idSchema,
    version: z.number().int().positive(),
    asOfDate: isoDateSchema,
    obligationIds: z.array(idSchema),
    actions: z.array(fundingActionSchema),
    status: planStatusSchema,
    estimatedCostCents: centsSchema.nullable(),
    costBreakdown: z.record(z.string().min(1), centsSchema),
    riskFlags: z.array(z.string().min(1)),
    /** Facts the explainer may quote. Not prose from a language model. */
    explanationFacts: z.array(z.string().min(1)),
    assumptionIds: z.array(idSchema),
    forecastHash: z.string().min(1),
    /** ISO-8601 timestamp when the plan object was created. */
    createdAt: z.string().datetime({ offset: true }),
    contractSchemaVersion: z.literal(CONTRACT_SCHEMA_VERSION),
  })
  .strict();

/** See `fundingPlanSchema`. */
export type FundingPlan = z.infer<typeof fundingPlanSchema>;

/**
 * An instrument the optimizer refused to use, with a reason a person can read.
 * Hypothetical facilities and retirement accounts belong here when they are excluded.
 */
export const excludedInstrumentSchema = z
  .object({
    id: idSchema,
    reason: z.string().min(1),
  })
  .strict();

/** See `excludedInstrumentSchema`. */
export type ExcludedInstrument = z.infer<typeof excludedInstrumentSchema>;

/**
 * One day of the projector.
 * `protectedClosingCents` excludes unconfirmed inflows.
 * `conditionalClosingCents` includes them and every decision that depends on them must be flagged.
 * `checkingClosingCents` and `savingsClosingCents` are the lane the UI is currently explaining;
 * the two explicit lane fields are authoritative for safe-to-spend versus best case.
 * `policyBreaches` is empty on a feasible day. A non-empty list means that day cannot be executed.
 */
export const dailyForecastSchema = z
  .object({
    date: isoDateSchema,
    checkingClosingCents: centsSchema,
    savingsClosingCents: centsSchema,
    protectedClosingCents: centsSchema,
    conditionalClosingCents: centsSchema,
    events: z.array(z.string()),
    policyBreaches: z.array(z.string()),
  })
  .strict();

/** See `dailyForecastSchema`. */
export type DailyForecast = z.infer<typeof dailyForecastSchema>;

/**
 * The engine's chosen plan plus the candidates it compared.
 * `plan` is present even when `plan.status` is `infeasible`: the object then
 * explains the shortfall instead of pretending a funding path exists.
 * `rankingPolicy` echoes `FUNDING_RANKING_POLICY` so the UI can show the order
 * without hard-coding a second copy.
 */
export const fundingDecisionSchema = z
  .object({
    plan: fundingPlanSchema,
    candidates: z.array(fundingPlanSchema),
    forecast: z.array(dailyForecastSchema),
    excludedInstruments: z.array(excludedInstrumentSchema),
    rankingPolicy: z.array(z.string().min(1)),
  })
  .strict();

/** See `fundingDecisionSchema`. */
export type FundingDecision = z.infer<typeof fundingDecisionSchema>;

/**
 * A credit facility that exists only as an educational comparison.
 * `eligibleForDueDateFeasibility` is the literal `false`. Do not widen it.
 * `scenarioOnly` is the literal `true`.
 */
export const hypotheticalFacilitySchema = z
  .object({
    id: idSchema,
    kind: z.enum(["hypothetical_heloc", "hypothetical_sbloc"]),
    title: z.string().min(1),
    /** Sentence shown in the UI. Must say that an application is required. */
    disclosure: z.string().min(1),
    eligibleForDueDateFeasibility: z.literal(false),
    scenarioOnly: z.literal(true),
  })
  .strict();

/** See `hypotheticalFacilitySchema`. */
export type HypotheticalFacility = z.infer<typeof hypotheticalFacilitySchema>;
