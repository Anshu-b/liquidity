/**
 * @module
 * Read-only view model for the Jeronimo decision screen.
 *
 * Import this file directly:
 * `import { fundingAnalysisSchema } from "@/lib/contracts/fundingAnalysis"`.
 * It is not re-exported from `@/lib/contracts` and it is not stored in Convex.
 * `CONTRACT_SCHEMA_VERSION` stays `2026-10-24.1`. `FundingPlan` is unchanged.
 *
 * An adapter (not this file) fills the object from `optimizeFunding`,
 * `evaluateScenarioImpact`, and `toPurchaseImpactResult`. Animation code reads
 * this object and does not compute money. Integer cents. Dates are `YYYY-MM-DD`.
 *
 * Status mapping the adapter must use:
 * - engine `ready` → `feasible`
 * - engine `needs_approval` or `conditional` → `needs_approval`
 * - engine `infeasible` → `infeasible`
 * - `executed` is never a member of this view
 * `conditional` means the plan still depends on an unverified inflow. It is
 * not `feasible`. `recommendedCandidateId` is null when `status` is `infeasible`.
 */
import { z } from "zod";
import { assetRuleSchema, instrumentKeySchema } from "@/lib/contracts/assetPolicies";
import { idSchema } from "@/lib/contracts/common";
import { isoDateSchema } from "@/lib/contracts/dates";
import { strategyReasonCodeSchema } from "@/lib/contracts/explainability";
import { centsSchema } from "@/lib/contracts/money";

/** Checkout instrument. `card` is a credit-card draft. `debit` leaves checking on the purchase date. */
export const fundingCheckoutMethodSchema = z.enum(["card", "debit"]);

/** See `fundingCheckoutMethodSchema`. */
export type FundingCheckoutMethod = z.infer<typeof fundingCheckoutMethodSchema>;

/**
 * How the adapter classified one optimizer candidate.
 * `card_then_fund` means the purchase is on the card and these actions fund a later statement.
 * `cash` moves checking or savings only. `liquidate` sells lots. `credit_line` draws an
 * already-approved line. `hybrid` mixes at least two of those sources.
 */
export const fundingCandidateKindSchema = z.enum([
  "cash",
  "card_then_fund",
  "liquidate",
  "credit_line",
  "hybrid",
]);

/** See `fundingCandidateKindSchema`. */
export type FundingCandidateKind = z.infer<typeof fundingCandidateKindSchema>;

/** When a flow hits cash. `checkout` is the purchase moment. `later` is a subsequent funding action. */
export const fundingFlowPhaseSchema = z.enum(["checkout", "later"]);

/** See `fundingFlowPhaseSchema`. */
export type FundingFlowPhase = z.infer<typeof fundingFlowPhaseSchema>;

/** Node kinds the capital-flow diagram is allowed to draw. */
export const fundingNodeKindSchema = z.enum([
  "checking",
  "savings",
  "card",
  "holding",
  "credit_line",
  "purchase",
  "statement",
  "bill",
  "paycheck",
]);

/** See `fundingNodeKindSchema`. */
export type FundingNodeKind = z.infer<typeof fundingNodeKindSchema>;

/** Top-level verdict. See the module note for the engine-status mapping. */
export const fundingAnalysisStatusSchema = z.enum(["feasible", "needs_approval", "infeasible"]);

/** See `fundingAnalysisStatusSchema`. */
export type FundingAnalysisStatus = z.infer<typeof fundingAnalysisStatusSchema>;

/**
 * One rejection the engine actually produced.
 * `code` is a `StrategyReasonCode`. `text` is a deterministic sentence already
 * returned by the engine or by `compareStrategyCandidates`. Do not invent either.
 */
export const fundingRejectionSchema = z
  .object({
    code: strategyReasonCodeSchema,
    text: z.string().min(1).max(400),
  })
  .strict();

/** See `fundingRejectionSchema`. */
export type FundingRejection = z.infer<typeof fundingRejectionSchema>;

/**
 * Modeled cash cost of one candidate, in cents.
 * `shortTermTaxCents` and `longTermTaxCents` are null together when the engine
 * published only a combined `capital_gains_tax` and the adapter could not see
 * the gain legs. In that case `combinedTaxCents` holds the published total.
 * When the split is known, `combinedTaxCents` equals the sum of the two legs.
 * `totalCents` is null when the engine left `estimatedCostCents` null.
 * `totalUnavailableReason` is then required, and is null when a total exists.
 * `forgoneYieldCents` is the pre-tax savings yield the engine already priced.
 */
export const fundingAnalysisCostSchema = z
  .object({
    interestCents: centsSchema,
    shortTermTaxCents: centsSchema.nullable(),
    longTermTaxCents: centsSchema.nullable(),
    combinedTaxCents: centsSchema.nullable(),
    feesCents: centsSchema,
    forgoneYieldCents: centsSchema,
    totalCents: centsSchema.nullable(),
    totalUnavailableReason: z.string().min(1).max(240).nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const splitKnown = value.shortTermTaxCents !== null || value.longTermTaxCents !== null;
    if (splitKnown && (value.shortTermTaxCents === null || value.longTermTaxCents === null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Short-term and long-term tax are both set or both null.",
      });
    }
    if (
      value.shortTermTaxCents !== null &&
      value.longTermTaxCents !== null &&
      value.combinedTaxCents !== null &&
      value.combinedTaxCents !== value.shortTermTaxCents + value.longTermTaxCents
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "combinedTaxCents must equal the short-term and long-term legs.",
      });
    }
    if (value.totalCents === null && value.totalUnavailableReason === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["totalUnavailableReason"],
        message: "A null total needs totalUnavailableReason.",
      });
    }
    if (value.totalCents !== null && value.totalUnavailableReason !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["totalUnavailableReason"],
        message: "totalUnavailableReason is null when totalCents is set.",
      });
    }
  });

/** See `fundingAnalysisCostSchema`. */
export type FundingAnalysisCost = z.infer<typeof fundingAnalysisCostSchema>;

/**
 * One animated path from a source node to a use node.
 * `amountCents` is the flow, not a second cost. `costCents` is the modeled
 * cost attributed to this leg, or 0 when the engine did not split cost by leg.
 * `phase: "checkout"` is only the card or debit purchase. A later sale or
 * transfer that funds a statement uses `phase: "later"`.
 */
export const fundingFlowSchema = z
  .object({
    id: idSchema,
    fromNode: idSchema,
    toNode: idSchema,
    amountCents: centsSchema,
    date: isoDateSchema,
    phase: fundingFlowPhaseSchema,
    costCents: centsSchema,
    constraintIds: z.array(z.string().min(1).max(120)),
  })
  .strict();

/** See `fundingFlowSchema`. */
export type FundingFlow = z.infer<typeof fundingFlowSchema>;

/** Lowest closing balance the engine reported for this candidate. */
export const fundingLowestBalanceSchema = z
  .object({
    accountId: idSchema,
    cents: centsSchema,
    date: isoDateSchema,
  })
  .strict();

/** See `fundingLowestBalanceSchema`. */
export type FundingLowestBalance = z.infer<typeof fundingLowestBalanceSchema>;

/** One day a reserve floor did not hold. `shortfallCents` is floor minus balance, in cents. */
export const fundingFloorViolationSchema = z
  .object({
    accountId: idSchema,
    date: isoDateSchema,
    balanceCents: centsSchema,
    floorCents: centsSchema,
    shortfallCents: centsSchema,
  })
  .strict();

/** See `fundingFloorViolationSchema`. */
export type FundingFloorViolation = z.infer<typeof fundingFloorViolationSchema>;

/**
 * What the candidate does to the portfolio.
 * `protectedInstrumentKeys` lists holdings the policy removed from the sale.
 * `illustrativeGainCents` is the pre-tax gain the engine priced, or null when
 * no gain leg was available. It is not a tax refund.
 */
export const fundingPortfolioImpactSchema = z
  .object({
    soldInstrumentKeys: z.array(instrumentKeySchema),
    protectedInstrumentKeys: z.array(instrumentKeySchema),
    illustrativeGainCents: centsSchema.nullable(),
    notes: z.array(z.string().min(1).max(400)),
  })
  .strict();

/** See `fundingPortfolioImpactSchema`. */
export type FundingPortfolioImpact = z.infer<typeof fundingPortfolioImpactSchema>;

/** One candidate the engine enumerated. Plain `label` is safe to show. */
export const fundingAnalysisCandidateSchema = z
  .object({
    id: idSchema,
    kind: fundingCandidateKindSchema,
    label: z.string().min(1).max(200),
    feasible: z.boolean(),
    rejectionReasons: z.array(fundingRejectionSchema),
    costs: fundingAnalysisCostSchema,
    checkoutMethod: fundingCheckoutMethodSchema,
    flows: z.array(fundingFlowSchema),
    lowestBalance: fundingLowestBalanceSchema,
    floorViolations: z.array(fundingFloorViolationSchema),
    portfolioImpact: fundingPortfolioImpactSchema,
  })
  .strict();

/** See `fundingAnalysisCandidateSchema`. */
export type FundingAnalysisCandidate = z.infer<typeof fundingAnalysisCandidateSchema>;

/**
 * A diagram node. `balanceCents` is the as-of balance, credit limit headroom,
 * bill amount, or paycheck amount, in cents. `locked` is true when a confirmed
 * policy blocks selling or drawing that node.
 */
export const fundingAnalysisNodeSchema = z
  .object({
    id: idSchema,
    kind: fundingNodeKindSchema,
    label: z.string().min(1).max(120),
    locked: z.boolean(),
    balanceCents: centsSchema,
  })
  .strict();

/** See `fundingAnalysisNodeSchema`. */
export type FundingAnalysisNode = z.infer<typeof fundingAnalysisNodeSchema>;

/** One forecast day. Closings are integer cents from `projectDailyBalances` or the preview lanes. */
export const fundingAnalysisDaySchema = z
  .object({
    date: isoDateSchema,
    checkingClosingCents: centsSchema,
    savingsClosingCents: centsSchema,
  })
  .strict();

/** See `fundingAnalysisDaySchema`. */
export type FundingAnalysisDay = z.infer<typeof fundingAnalysisDaySchema>;

/** A chart marker. `amountCents` is the event amount, not a closing balance. */
export const fundingAnalysisMarkerSchema = z
  .object({
    id: idSchema,
    date: isoDateSchema,
    label: z.string().min(1).max(160),
    amountCents: centsSchema,
    kind: z.enum(["purchase", "bill", "statement", "paycheck", "floor", "funding"]),
  })
  .strict();

/** See `fundingAnalysisMarkerSchema`. */
export type FundingAnalysisMarker = z.infer<typeof fundingAnalysisMarkerSchema>;

/**
 * Three forecast lanes.
 * `baseline` has no purchase. `withPurchase` applies the purchase and no new
 * funding. `withPlan` is the optimized lane, and is empty when that plan is
 * infeasible. Do not draw an empty `withPlan` as a success.
 */
export const fundingAnalysisTimelineSchema = z
  .object({
    checkingFloorCents: centsSchema,
    savingsFloorCents: centsSchema,
    baseline: z.array(fundingAnalysisDaySchema),
    withPurchase: z.array(fundingAnalysisDaySchema),
    withPlan: z.array(fundingAnalysisDaySchema),
    markers: z.array(fundingAnalysisMarkerSchema),
  })
  .strict();

/** See `fundingAnalysisTimelineSchema`. */
export type FundingAnalysisTimeline = z.infer<typeof fundingAnalysisTimelineSchema>;

/** A confirmed policy the adapter applied before ranking. */
export const fundingPolicyAppliedSchema = z
  .object({
    instrumentKey: instrumentKeySchema,
    rule: assetRuleSchema,
    label: z.string().min(1).max(200),
  })
  .strict();

/** See `fundingPolicyAppliedSchema`. */
export type FundingPolicyApplied = z.infer<typeof fundingPolicyAppliedSchema>;

/**
 * Identifiers a developer inspector may show.
 * Consumer copy does not read this object.
 */
export const fundingAnalysisDebugSchema = z
  .object({
    engineVersion: z.string().min(1).max(40),
    planIds: z.array(z.string().min(1)),
    candidateIds: z.array(z.string().min(1)),
    forecastHash: z.string().min(1).nullable(),
    obligationIds: z.array(z.string().min(1)),
  })
  .strict();

/** See `fundingAnalysisDebugSchema`. */
export type FundingAnalysisDebug = z.infer<typeof fundingAnalysisDebugSchema>;

/**
 * The decision-screen payload.
 * `recommendedCandidateId` names a feasible candidate, or is null when none is.
 */
export const fundingAnalysisSchema = z
  .object({
    asOfDate: isoDateSchema,
    purchaseAmountCents: centsSchema,
    merchant: z.string().min(1).max(80),
    status: fundingAnalysisStatusSchema,
    recommendedCandidateId: idSchema.nullable(),
    candidates: z.array(fundingAnalysisCandidateSchema),
    nodes: z.array(fundingAnalysisNodeSchema),
    timeline: fundingAnalysisTimelineSchema,
    policiesApplied: z.array(fundingPolicyAppliedSchema),
    debug: fundingAnalysisDebugSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === "infeasible" && value.recommendedCandidateId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recommendedCandidateId"],
        message: "An infeasible analysis has no recommended candidate.",
      });
    }
    if (
      value.recommendedCandidateId !== null &&
      !value.candidates.some(
        (candidate) => candidate.id === value.recommendedCandidateId && candidate.feasible,
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recommendedCandidateId"],
        message: "recommendedCandidateId must be a feasible candidate.",
      });
    }
    const nodeIds = new Set(value.nodes.map((node) => node.id));
    value.candidates.forEach((candidate, index) => {
      candidate.flows.forEach((flow, flowIndex) => {
        if (!nodeIds.has(flow.fromNode) || !nodeIds.has(flow.toNode)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["candidates", index, "flows", flowIndex],
            message: "Flow endpoints must be nodes on this analysis.",
          });
        }
      });
    });
  });

/** See `fundingAnalysisSchema`. */
export type FundingAnalysis = z.infer<typeof fundingAnalysisSchema>;
