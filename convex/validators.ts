/**
 * @module
 * Convex value validators that mirror `lib/contracts`.
 *
 * Convex cannot import the Zod schemas as its storage validators, so this file
 * repeats the discriminants. If a union in `lib/contracts/enums.ts` changes, change
 * it here in the same pull request. Cent fields are `v.number()` and must be
 * integers. This module does not connect to a deployment.
 */
import { v } from "convex/values";

/** Matches `Provenance`. */
export const provenance = v.object({
  origin: v.union(
    v.literal("scenario"),
    v.literal("manual_demo"),
    v.literal("nessie_sandbox"),
    v.literal("crs_test"),
    v.literal("public_market_data"),
    v.literal("fhfa_index"),
  ),
  observedAt: v.string(),
  verification: v.union(
    v.literal("confirmed"),
    v.literal("expected"),
    v.literal("estimated"),
    v.literal("stale"),
    v.literal("unavailable"),
  ),
  providerReference: v.optional(v.string()),
});

/** Matches `TaxLot`. Quantity stays a decimal string. */
export const taxLot = v.object({
  id: v.string(),
  acquiredOn: v.string(),
  quantity: v.string(),
  remainingCostBasisCents: v.number(),
  eligibleForSpecificIdentification: v.boolean(),
});

/** Matches `CreditTerms`. */
export const creditTerms = v.object({
  rateVariability: v.union(v.literal("fixed"), v.literal("variable")),
  maxLtv: v.optional(v.number()),
  collateralAccountIds: v.optional(v.array(v.string())),
});

/** Matches `FundingAction`. */
export const fundingAction = v.object({
  id: v.string(),
  kind: v.union(
    v.literal("checking_cash"),
    v.literal("savings_transfer"),
    v.literal("sell_security"),
    v.literal("sell_crypto"),
    v.literal("existing_credit_line"),
    v.literal("existing_heloc"),
    v.literal("hypothetical_heloc"),
    v.literal("hypothetical_sbloc"),
  ),
  sourceId: v.string(),
  destinationId: v.optional(v.string()),
  amountCents: v.number(),
  effectiveOn: v.string(),
  expectedSettlementOn: v.string(),
  approvalRequired: v.boolean(),
  facilityId: v.optional(v.string()),
  scenarioOnly: v.boolean(),
});

/** Matches `DailyForecast`. */
export const dailyForecast = v.object({
  date: v.string(),
  checkingClosingCents: v.number(),
  savingsClosingCents: v.number(),
  protectedClosingCents: v.number(),
  conditionalClosingCents: v.number(),
  events: v.array(v.string()),
  policyBreaches: v.array(v.string()),
});
