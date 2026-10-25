/**
 * @module
 * Dry-run scenario preview shared by the demo lab and a future purchase-impact route.
 *
 * Money fields are integer cents. Dates are scenario-local `YYYY-MM-DD`.
 * The evaluator that fills this shape lives in `@/lib/finance` and does not
 * write. `CONTRACT_SCHEMA_VERSION` is unchanged: nothing stored gained a field.
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import { horizonDaysSchema, verificationSchema } from "@/lib/contracts/enums";
import { centsSchema } from "@/lib/contracts/money";
import { annualRateSchema } from "@/lib/contracts/money";
import { idSchema } from "@/lib/contracts/common";
import { purchaseDraftSchema, purchasePaymentMethodSchema } from "@/lib/contracts/extension";
import {
  dailyForecastSchema,
  excludedInstrumentSchema,
  fundingPlanSchema,
} from "@/lib/contracts/funding";

/** Chart window. `7` and `30` slice a longer engine run; they are not stored horizons. */
export const previewHorizonDaysSchema = z.union([
  z.literal(7),
  z.literal(30),
  z.literal(60),
  z.literal(180),
]);

/** See `previewHorizonDaysSchema`. */
export type PreviewHorizonDays = z.infer<typeof previewHorizonDaysSchema>;

/**
 * One draft change. Order is significant and is part of the scenario hash.
 * Amounts are cents. Rates are decimal annual rates. Dates are scenario-local.
 */
export const proposedChangeSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("payroll_delay"),
      /** Calendar days added to the expected date. `0` is a no-op. Never marks the inflow verified. */
      days: z.number().int().min(0).max(14),
      /** When omitted, the earliest unverified inflow moves. */
      inflowId: idSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("checking_floor"),
      checkingFloorCents: z.number().int().nonnegative().max(100_000_000),
    })
    .strict(),
  z
    .object({
      type: z.literal("savings_floor"),
      savingsFloorCents: z.number().int().nonnegative().max(100_000_000),
    })
    .strict(),
  z
    .object({
      type: z.literal("expense"),
      /** `0` adds nothing. */
      amountCents: z.number().int().nonnegative().max(10_000_000),
      dueOn: isoDateSchema,
      title: z.string().min(1).max(80).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("market_stress"),
      /** Decimal haircut. `0.1` is 10%. `0.25` is the separate recorded demo event, not a lab value. */
      dropRatio: z.union([z.literal(0), z.literal(0.1), z.literal(0.2), z.literal(0.3)]),
    })
    .strict(),
  z
    .object({
      type: z.literal("borrowing_apr"),
      /** Decimal annual rate. Applied only to an account that already has an APR. */
      annualRate: annualRateSchema,
      accountId: idSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("purchase"),
      /** Reviewed extension draft. Cents, USD, and the scenario date live here. */
      purchase: purchaseDraftSchema,
      /**
       * `checking` leaves cash on `intendedPurchaseOn`.
       * `credit_card` does not. Omitted means the method is unknown and the purchase is not applied.
       */
      paymentMethod: purchasePaymentMethodSchema.optional(),
      cardAccountId: idSchema.optional(),
    })
    .strict(),
]);

/** See `proposedChangeSchema`. */
export type ProposedChange = z.infer<typeof proposedChangeSchema>;

/** A modeled assumption the preview is willing to show. */
export const scenarioAssumptionSchema = z
  .object({
    id: idSchema,
    label: z.string().min(1).max(240),
    verification: verificationSchema,
  })
  .strict();

/** See `scenarioAssumptionSchema`. */
export type ScenarioAssumption = z.infer<typeof scenarioAssumptionSchema>;

/**
 * A causal mark plotted from server inputs.
 * `amountCents` is the event amount, not a closing balance.
 */
export const scenarioMarkerSchema = z
  .object({
    id: idSchema,
    date: isoDateSchema,
    amountCents: centsSchema,
    title: z.string().min(1).max(120),
    source: z.enum(["obligation", "inflow", "funding_action", "purchase"]),
    verification: verificationSchema,
    lane: z.enum(["baseline", "disrupted", "optimized", "shared"]),
    account: z.enum(["checking", "savings", "credit_card"]),
    /** Present when the mark is a funding action from a specific plan. */
    planId: idSchema.optional(),
  })
  .strict();

/** See `scenarioMarkerSchema`. */
export type ScenarioMarker = z.infer<typeof scenarioMarkerSchema>;

/** Card or debit timing for one purchase change. Cash figures are cents. */
export const purchaseEffectSchema = z
  .object({
    method: z.enum(["debit", "credit_card", "unspecified"]),
    /** False when the method was rejected. The lanes then omit that purchase. */
    applied: z.boolean(),
    affordability: z.enum(["covered", "tradeoffs", "not_safely_funded", "insufficient_data"]),
    rejectionReasons: z.array(z.string().min(1)),
    cardCapacity: z.enum(["sufficient", "insufficient", "unknown", "not_applicable"]),
    immediate: z
      .object({
        /** Negative when checking loses cash on the purchase date. Omitted for a card purchase. */
        debitCashDeltaCents: centsSchema.optional(),
        /** Negative when known available credit shrinks. Omitted when capacity is unknown. */
        cardAvailableCreditDeltaCents: centsSchema.optional(),
      })
      .strict(),
    paymentTiming: z
      .object({
        existingStatementDueCents: centsSchema.nullable(),
        existingStatementDueOn: isoDateSchema.nullable(),
        /** True when every issued statement amount on that card is unchanged. */
        existingStatementUnchanged: z.boolean(),
        /** When the purchase's own cash leaves, or null when that date is not known. */
        projectedPurchasePayableOn: isoDateSchema.nullable(),
        timingConfidence: z.enum(["confirmed", "estimated", "unknown"]),
      })
      .strict(),
    newObligationId: idSchema.nullable(),
    /** Bills that already existed before this purchase. Not a second ledger. */
    existingObligations: z.array(
      z
        .object({
          id: idSchema,
          amountCents: centsSchema,
          dueDate: isoDateSchema,
          title: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict();

/** See `purchaseEffectSchema`. */
export type PurchaseEffect = z.infer<typeof purchaseEffectSchema>;

/** Reserve floors and the accounts a chart may switch between. Cents. */
export const scenarioReservesSchema = z
  .object({
    checkingAccountId: idSchema.nullable(),
    savingsAccountId: idSchema.nullable(),
    baselineCheckingFloorCents: centsSchema,
    baselineSavingsFloorCents: centsSchema,
    /** Floor used for the hypothetical and optimized lanes. */
    checkingFloorCents: centsSchema,
    savingsFloorCents: centsSchema,
  })
  .strict();

/** See `scenarioReservesSchema`. */
export type ScenarioReserves = z.infer<typeof scenarioReservesSchema>;

/**
 * Comparison figures already computed by the evaluator.
 * Headroom is minimum closing checking minus that lane's floor, in cents, and may be negative.
 * `incrementalFundingNeededCents` is the change in non-checking funding when the hypothetical
 * plan is feasible, or the uncovered floor gap when it is not.
 */
export const scenarioComparisonSchema = z
  .object({
    baselineMinCheckingCents: centsSchema.nullable(),
    hypotheticalMinCheckingCents: centsSchema.nullable(),
    optimizedMinCheckingCents: centsSchema.nullable(),
    baselineReserveHeadroomCents: centsSchema.nullable(),
    hypotheticalReserveHeadroomCents: centsSchema.nullable(),
    optimizedReserveHeadroomCents: centsSchema.nullable(),
    billsCoveredBaseline: z.boolean(),
    billsCoveredHypothetical: z.boolean(),
    billsCoveredOptimized: z.boolean().nullable(),
    incrementalFundingNeededCents: centsSchema.nullable(),
    baselineRaisedCents: centsSchema,
    hypotheticalRaisedCents: centsSchema.nullable(),
    estimatedCostCents: centsSchema.nullable(),
    policyViolations: z.array(z.string().min(1)),
    /** First disrupted day checking closes under its floor or below zero. */
    firstPotentialShortfallOn: isoDateSchema.nullable(),
  })
  .strict();

/** See `scenarioComparisonSchema`. */
export type ScenarioComparison = z.infer<typeof scenarioComparisonSchema>;

/**
 * Result of `evaluateScenarioImpact`.
 * `optimized` is null when no feasible hypothetical plan exists.
 * `persisted` is always false. This object is not a saved plan.
 */
export const scenarioImpactSchema = z
  .object({
    readOnly: z.literal(true),
    snapshotVersion: z.number().int().nonnegative(),
    scenarioHash: z.string().regex(/^[0-9a-f]{16}$/),
    asOfDate: isoDateSchema,
    previewHorizonDays: previewHorizonDaysSchema,
    engineHorizonDays: horizonDaysSchema,
    uncertainty: z.array(z.string().min(1)),
    warnings: z.array(z.string().min(1)),
    assumptions: z.array(scenarioAssumptionSchema),
    changes: z.array(proposedChangeSchema),
    purchase: purchaseEffectSchema.nullable(),
    reserves: scenarioReservesSchema,
    markers: z.array(scenarioMarkerSchema),
    lanes: z
      .object({
        baseline: z.array(dailyForecastSchema),
        /** Unfunded forecast after the draft changes. */
        disrupted: z.array(dailyForecastSchema),
        /** Null when the hypothetical plan is infeasible. Not a repaired path. */
        optimized: z.array(dailyForecastSchema).nullable(),
      })
      .strict(),
    comparison: scenarioComparisonSchema,
    /**
     * Protected-lane safe to spend from `assessSafeToSpend`.
     * `beforeCents` is the workspace before the draft. `afterCents` is the same
     * search after the draft is applied. Both are null when checking is not
     * verified, and neither is a forecast balance. The search does not return
     * a negative. A purchase-impact debit that exceeds `beforeCents` reports
     * the signed gap on `PurchaseImpactResult`, not here.
     */
    safeToSpend: z
      .object({
        beforeCents: centsSchema.nullable(),
        afterCents: centsSchema.nullable(),
      })
      .strict(),
    strategy: z
      .object({
        feasible: z.boolean(),
        optimizedAvailable: z.boolean(),
        persisted: z.literal(false),
        baselinePlan: fundingPlanSchema,
        hypotheticalPlan: fundingPlanSchema,
        excludedInstruments: z.array(excludedInstrumentSchema),
        baselineForecastHash: z.string().min(1),
        hypotheticalForecastHash: z.string().min(1),
      })
      .strict(),
  })
  .strict();

/** See `scenarioImpactSchema`. */
export type ScenarioImpact = z.infer<typeof scenarioImpactSchema>;

/** A value the server pulled into range, with both numbers so the clamp is visible. */
export const scenarioClampSchema = z
  .object({
    field: z.string().min(1).max(80),
    requested: z.union([z.number(), z.string()]),
    applied: z.union([z.number(), z.string()]),
  })
  .strict();

/** See `scenarioClampSchema`. */
export type ScenarioClamp = z.infer<typeof scenarioClampSchema>;

/**
 * `POST /api/scenario-preview`.
 * `expectedSnapshotVersion` must match the session. The route does not bump it.
 * `clampProfile` narrows slider ranges. `none` only applies the schema bounds.
 */
export const scenarioPreviewRequestSchema = z
  .object({
    expectedSnapshotVersion: z.number().int().nonnegative(),
    clientNonce: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    previewHorizonDays: previewHorizonDaysSchema.optional(),
    engineHorizonDays: horizonDaysSchema.optional(),
    clampProfile: z.enum(["alex_lab", "jordan_lab", "none"]).optional(),
    changes: z.array(proposedChangeSchema).max(8),
  })
  .strict();

/** See `scenarioPreviewRequestSchema`. */
export type ScenarioPreviewRequest = z.infer<typeof scenarioPreviewRequestSchema>;

/** Success body for `POST /api/scenario-preview`. `requestId` and `clientNonce` are not part of the hash. */
export const scenarioPreviewResponseSchema = scenarioImpactSchema
  .extend({
    requestId: z.string().min(8).max(200),
    clientNonce: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    clamps: z.array(scenarioClampSchema),
  })
  .strict();

/** See `scenarioPreviewResponseSchema`. */
export type ScenarioPreviewResponse = z.infer<typeof scenarioPreviewResponseSchema>;
