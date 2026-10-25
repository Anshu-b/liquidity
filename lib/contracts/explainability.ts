/**
 * @module
 * Explainable strategy comparison.
 *
 * `reasonCodes` are an additive field on a candidate evaluation. `FundingPlan`
 * is unchanged, so `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. Dollar
 * amounts are integer cents copied from the engine. A model may rephrase
 * `facts` and must not add a number that is not already in them.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { centsSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";

/**
 * Why a candidate was ranked or rejected.
 * Each code is produced from a feasibility check, a sale-leg validation, a
 * liquidation hard violation, an engine risk flag, or a comparison of server
 * cost totals. Callers do not invent a code for a candidate the engine did
 * not evaluate.
 */
export const STRATEGY_REASON_CODES = [
  "blocked_by_policy",
  "insufficient_liquidity",
  "settlement_too_late",
  "unapproved_credit",
  "unfavorable_cost",
  "portfolio_risk",
  "insufficient_data",
] as const;

export const strategyReasonCodeSchema = z.enum(STRATEGY_REASON_CODES);
/** See `STRATEGY_REASON_CODES`. */
export type StrategyReasonCode = z.infer<typeof strategyReasonCodeSchema>;

/**
 * One funding leg on a candidate card.
 * `amountCents` is the action amount, not a second cost. Dates are
 * `YYYY-MM-DD` scenario dates.
 */
export const strategyCompositionLegSchema = z
  .object({
    kind: z.string().min(1),
    sourceId: idSchema,
    amountCents: centsSchema,
    effectiveOn: isoDateSchema,
    expectedSettlementOn: isoDateSchema,
  })
  .strict();

/** See `strategyCompositionLegSchema`. */
export type StrategyCompositionLeg = z.infer<typeof strategyCompositionLegSchema>;

/**
 * One evaluated candidate.
 * `rank` is 1-based among eligible rows and null when the candidate is
 * rejected. `costBreakdown` values are cents. When `estimatedCostCents` is
 * non-null, those values sum to it. `facts` are deterministic sentences.
 */
export const strategyCandidateEvaluationSchema = z
  .object({
    candidateId: idSchema,
    label: z.string().min(1).max(200),
    eligible: z.boolean(),
    rank: z.number().int().positive().nullable(),
    reasonCodes: z.array(strategyReasonCodeSchema),
    facts: z.array(z.string().min(1)).min(1),
    estimatedCostCents: centsSchema.nullable(),
    costBreakdown: z.record(z.string().min(1), centsSchema),
    composition: z.array(strategyCompositionLegSchema),
    /** Canonical instrument keys this candidate would sell. Empty when it sells nothing. */
    saleInstrumentKeys: z.array(z.string().min(1)),
    settlementConfidence: z.enum(["modeled", "late", "unknown"]),
    dependsOnExpectedIncome: z.boolean(),
    policyRestricted: z.boolean(),
  })
  .strict();

/** See `strategyCandidateEvaluationSchema`. */
export type StrategyCandidateEvaluation = z.infer<typeof strategyCandidateEvaluationSchema>;

/** Sentence shown when every candidate fails a hard constraint. */
export const NO_FEASIBLE_STRATEGY = "No feasible strategy under these constraints";

/**
 * Ranked eligible candidates and the rejected list.
 * `eligible` holds at most five rows. `omittedFeasibleCount` is how many
 * additional feasible candidates the cap hid. `recommendedId` is null when
 * `infeasible` is true.
 */
export const strategyComparisonSchema = z
  .object({
    recommendedId: idSchema.nullable(),
    eligible: z.array(strategyCandidateEvaluationSchema).max(5),
    rejected: z.array(strategyCandidateEvaluationSchema),
    infeasible: z.boolean(),
    headline: z.string().min(1),
    /** Current ranking preference. Not a claim that one portfolio is optimal. */
    preferenceNote: z.string().min(1),
    rankingPolicy: z.array(z.string().min(1)),
    omittedFeasibleCount: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.infeasible !== (value.eligible.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "infeasible is true only when no candidate is eligible",
      });
    }
    if (value.infeasible && value.headline !== NO_FEASIBLE_STRATEGY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An infeasible comparison uses the fixed headline.",
      });
    }
    if (value.infeasible && value.recommendedId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An infeasible comparison has no recommended id.",
      });
    }
    if (
      value.recommendedId !== null &&
      !value.eligible.some((row) => row.candidateId === value.recommendedId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "recommendedId must be an eligible candidate.",
      });
    }
    value.eligible.forEach((row, index) => {
      if (!row.eligible || row.rank !== index + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["eligible", index],
          message: "Eligible rows are ranked from 1 in list order.",
        });
      }
      if (row.saleInstrumentKeys.includes("US_EQUITY:NVDA")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["eligible", index, "saleInstrumentKeys"],
          message: "US_EQUITY:NVDA cannot be an eligible sale.",
        });
      }
    });
    for (const row of value.rejected) {
      if (row.eligible || row.rank !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Rejected rows are unranked.",
        });
      }
    }
  });

/** See `strategyComparisonSchema`. */
export type StrategyComparison = z.infer<typeof strategyComparisonSchema>;
