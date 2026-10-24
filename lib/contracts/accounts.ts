/**
 * @module
 * Accounts, holdings, tax lots, and property.
 *
 * Cash balances, amounts owed, market values, and credit limits are integer
 * cents. Interest rates are decimal annual rates (`0.095` = 9.5%).
 */
import { z } from "zod";
import { isoDateSchema } from "@/lib/contracts/dates";
import {
  accountKindSchema,
  creditFacilitySchema,
  holdingKindSchema,
  valuationMethodSchema,
} from "@/lib/contracts/enums";
import { annualRateSchema, centsSchema } from "@/lib/contracts/money";
import {
  decimalQuantitySchema,
  idSchema,
  provenanceSchema,
  unitRatioSchema,
} from "@/lib/contracts/common";

/**
 * One tax lot inside a holding.
 * `quantity` and `remainingCostBasisCents` shrink together when a specific lot is sold.
 * Basis is not the tax owed. The engine applies a caller-supplied rate later.
 */
export const taxLotSchema = z
  .object({
    id: idSchema,
    /** Scenario date the lot was acquired. Not a timezone-shifted instant. */
    acquiredOn: isoDateSchema,
    /** Units still held, as a decimal string. */
    quantity: decimalQuantitySchema,
    /** Unsold cost basis allocated to `quantity`, in cents. */
    remainingCostBasisCents: centsSchema,
    /** When true, a plan may name this lot instead of averaging all lots. */
    eligibleForSpecificIdentification: z.boolean(),
  })
  .strict();

/** See `taxLotSchema`. */
export type TaxLot = z.infer<typeof taxLotSchema>;

/**
 * Terms for a credit facility.
 * `maxLtv` is a collateral covenant, not an interest rate.
 * `collateralAccountIds` name the accounts whose sale must reduce borrowing capacity.
 * The same units cannot be counted once as sale proceeds and again as untouched collateral.
 */
export const creditTermsSchema = z
  .object({
    rateVariability: z.enum(["fixed", "variable"]),
    maxLtv: unitRatioSchema.optional(),
    collateralAccountIds: z.array(idSchema).optional(),
  })
  .strict();

/** See `creditTermsSchema`. */
export type CreditTerms = z.infer<typeof creditTermsSchema>;

/**
 * A balance-sheet account for one persona.
 *
 * Cash accounts (`checking`, `savings`) carry `balanceCents`.
 * Credit cards carry `currentBalanceCents` (everything owed today) and
 * `statementBalanceCents` (the amount that must be paid to avoid interest while
 * a grace period is active). Those two figures are different on purpose.
 * Lines of credit carry `creditLimitCents`, `availableCreditCents`, and
 * `outstandingBalanceCents`.
 *
 * `fundingEligible` lets the optimizer draw the account.
 * `executionEnabled` lets a live provider move money. Seeded demo accounts set
 * this to false. Nothing in the scaffold sets it to true.
 * `includedInForecast` means the projector knows about the account. An account
 * can be visible and still be ineligible as a funding source (Alex's brokerage).
 */
export const financialAccountSchema = z
  .object({
    id: idSchema,
    personaId: idSchema,
    kind: accountKindSchema,
    name: z.string().min(1),
    balanceCents: centsSchema.optional(),
    marketValueCents: centsSchema.optional(),
    creditLimitCents: centsSchema.optional(),
    availableCreditCents: centsSchema.optional(),
    outstandingBalanceCents: centsSchema.optional(),
    /** Decimal annual percentage rate. `0.2499` is 24.99%. */
    apr: annualRateSchema.optional(),
    /** Decimal annual percentage yield. `0.0375` is 3.75%. */
    apy: annualRateSchema.optional(),
    statementBalanceCents: centsSchema.optional(),
    currentBalanceCents: centsSchema.optional(),
    minimumDueCents: centsSchema.optional(),
    dueDate: isoDateSchema.optional(),
    statementCloseDate: isoDateSchema.optional(),
    /** When true and the statement is paid in full, do not invent interest savings from paying early. */
    gracePeriodAssumed: z.boolean().optional(),
    institution: z.string().min(1).optional(),
    /** Provider account id. Only set from a real provider observation. */
    providerAccountId: z.string().min(1).optional(),
    /** Distinguishes an SBLOC from a card or a HELOC when `kind` is shared. */
    creditFacility: creditFacilitySchema.optional(),
    creditTerms: creditTermsSchema.optional(),
    observation: provenanceSchema,
    includedInForecast: z.boolean(),
    fundingEligible: z.boolean(),
    executionEnabled: z.boolean(),
  })
  .strict();

/** See `financialAccountSchema`. */
export type FinancialAccount = z.infer<typeof financialAccountSchema>;

/**
 * A position inside a brokerage or crypto account.
 * `units` is a decimal string. `unitPriceCents` is the fiat mark for one whole unit.
 * `estimatedMarketValueCents` is the committed value in cents, not `units * price`
 * computed with binary floats at the boundary. Writers must supply a reconciled integer.
 * `collateralPledged` means this position is already encumbered and cannot also be sold
 * as if it were free and still support the same borrowing capacity.
 */
export const holdingSchema = z
  .object({
    id: idSchema,
    accountId: idSchema,
    assetKind: holdingKindSchema,
    /** Scenario symbol. A fixture symbol is not a live market quote. */
    symbol: z.string().min(1),
    units: decimalQuantitySchema,
    unitPriceCents: centsSchema,
    estimatedMarketValueCents: centsSchema,
    lots: z.array(taxLotSchema),
    collateralPledged: z.boolean(),
    observation: provenanceSchema,
  })
  .strict();

/** See `holdingSchema`. */
export type Holding = z.infer<typeof holdingSchema>;

/**
 * Real estate held by a persona.
 * Equity (`estimatedValueCents - outstandingMortgageCents`) is wealth, not cash.
 * `fhfa_ratio` is valid only when both index points were actually sourced.
 * The Jordan seed uses `scenario_assumption` and does not include index fields.
 */
export const propertySchema = z
  .object({
    id: idSchema,
    /** Region label. Use a real FHFA series id only when `valuationMethod` is `fhfa_ratio`. */
    locationRegion: z.string().min(1),
    boughtOn: isoDateSchema,
    purchasePriceCents: centsSchema,
    outstandingMortgageCents: centsSchema,
    hpiOriginal: z.number().finite().positive().optional(),
    hpiLatest: z.number().finite().positive().optional(),
    indexSeriesId: z.string().min(1).optional(),
    estimateDate: isoDateSchema.optional(),
    estimatedValueCents: centsSchema.optional(),
    valuationMethod: valuationMethodSchema,
    observation: provenanceSchema,
  })
  .strict();

/** See `propertySchema`. */
export type Property = z.infer<typeof propertySchema>;
