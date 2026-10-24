/**
 * @module
 * Expected outputs for the two public personas.
 *
 * These files are the grading key for the seed arithmetic the plan states in
 * dollars. They are not a substitute for the finance engine. Jordan's optimal
 * cash cost is intentionally null: the plan does not publish that number.
 */
import { z } from "zod";
import { CONTRACT_SCHEMA_VERSION } from "@/lib/contracts/version";

/** Oracle for Alex. Every cent figure is a `z.literal` so a drifted JSON file fails parsing. */
export const alexOracleSchema = z
  .object({
    schemaVersion: z.literal(CONTRACT_SCHEMA_VERSION),
    personaId: z.literal("alex"),
    asOfDate: z.literal("2026-10-24"),
    obligationsTotalCents: z.literal(450_900),
    checkingBalanceCents: z.literal(180_000),
    savingsBalanceCents: z.literal(600_000),
    checkingFloorCents: z.literal(100_000),
    savingsFloorCents: z.literal(200_000),
    onTimePayroll: z
      .object({
        paycheckId: z.literal("alex-payroll-oct"),
        paycheckDate: z.literal("2026-10-30"),
        paycheckCents: z.literal(219_000),
        checkingAfterInflowCents: z.literal(399_000),
        netSavingsContributionCents: z.literal(151_900),
        remainingContributionAfterPaycheckCents: z.literal(89_400),
        earlyTopUp: z
          .object({
            amountCents: z.literal(62_500),
            rentObligationId: z.literal("alex-rent"),
            rentDueDate: z.literal("2026-11-02"),
            bufferedPaymentDate: z.literal("2026-10-29"),
            suggestedInitiateOn: z.literal("2026-10-27"),
            assumedTransferLagBusinessDays: z.literal(1),
            amountIsMinimum: z.literal(true),
          })
          .strict(),
      })
      .strict(),
    delayedPayroll: z
      .object({
        scenarioEvent: z.literal("payroll_delayed"),
        demoDelayDays: z.literal(8),
        shiftedExpectedOn: z.literal("2026-11-07"),
        delayedBeyondObligation: z.literal("2026-11-05"),
        checkingRemainsCents: z.literal(180_000),
        netSavingsContributionCents: z.literal(370_900),
        feasible: z.literal(true),
        maxSavingsDrawCents: z.literal(400_000),
        horizonCheckingCents: z.literal(100_000),
        horizonSavingsCents: z.literal(229_100),
      })
      .strict(),
    notPartOfFundingIdentity: z
      .object({
        laterPaycheckId: z.literal("alex-payroll-nov"),
        laterPaycheckDate: z.literal("2026-11-13"),
        laterPaycheckCents: z.literal(219_000),
      })
      .strict(),
  })
  .strict();

/** See `alexOracleSchema`. Dollar forms: $4,509, $1,519, $3,709, and a $625 early top-up. */
export type AlexOracle = z.infer<typeof alexOracleSchema>;

/**
 * Oracle for Jordan. Structural facts from the plan only.
 * `costOracle` stays null until a later contract records an engine result on purpose.
 */
export const jordanOracleSchema = z
  .object({
    schemaVersion: z.literal(CONTRACT_SCHEMA_VERSION),
    personaId: z.literal("jordan"),
    asOfDate: z.literal("2026-10-24"),
    needCents: z.literal(4_000_000),
    dueDate: z.literal("2026-12-23"),
    horizonDays: z.literal(60),
    repaymentMonths: z.literal(6),
    protectedSpendableCashCents: z.literal(500_000),
    securitiesMarketValueCents: z.literal(14_500_000),
    cryptoMarketValueCents: z.literal(1_800_000),
    propertyEstimatedValueCents: z.literal(90_000_000),
    mortgageCents: z.literal(50_000_000),
    propertyEquityCents: z.literal(40_000_000),
    sbloc: z
      .object({
        accountId: z.literal("jordan-sbloc"),
        limitCents: z.literal(6_000_000),
        availableCents: z.literal(6_000_000),
        apr: z.literal(0.095),
        maxLtv: z.literal(0.5),
        rateVariability: z.literal("variable"),
        fundingKind: z.literal("existing_credit_line"),
      })
      .strict(),
    lots: z.tuple([
      z
        .object({
          id: z.literal("jordan-lot-a"),
          marketValueCents: z.literal(7_000_000),
          costBasisCents: z.literal(4_500_000),
        })
        .strict(),
      z
        .object({
          id: z.literal("jordan-lot-b"),
          marketValueCents: z.literal(7_500_000),
          costBasisCents: z.literal(7_000_000),
        })
        .strict(),
    ]),
    hypotheticalHeloc: z
      .object({
        id: z.literal("jordan-heloc-hypothetical"),
        eligibleForFeasibility: z.literal(false),
        requiredLabel: z.literal("Not an existing facility—requires application"),
      })
      .strict(),
    stressMarketDrop: z.literal(0.25),
    requiredComparisons: z.tuple([
      z.literal("cash_and_tax_lot_sale"),
      z.literal("existing_line"),
      z.literal("hybrid"),
    ]),
    costOracle: z.null(),
  })
  .strict();

/** See `jordanOracleSchema`. */
export type JordanOracle = z.infer<typeof jordanOracleSchema>;

/** Catalog of hidden personas. No dollar amounts. */
export const edgeCaseCatalogSchema = z
  .object({
    schemaVersion: z.literal(CONTRACT_SCHEMA_VERSION),
    note: z.string().min(1),
    personas: z
      .array(
        z
          .object({
            id: z.string().regex(/^T\d{2}$/),
            financialShape: z.string().min(1),
            mandatoryEdgeCase: z.string().min(1),
            expectedAssertion: z.string().min(1),
          })
          .strict(),
      )
      .length(12),
  })
  .strict();

/** See `edgeCaseCatalogSchema`. */
export type EdgeCaseCatalog = z.infer<typeof edgeCaseCatalogSchema>;
