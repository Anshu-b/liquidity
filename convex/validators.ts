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

/** Matches `Actor`. The client does not get to pick this on a browser-origin call. */
export const actorName = v.union(
  v.literal("system"),
  v.literal("user"),
  v.literal("claude"),
  v.literal("creao"),
  v.literal("gateway"),
  v.literal("provider"),
);

/** Matches `WorkCommand`. */
export const workCommand = v.union(
  v.literal("propose"),
  v.literal("request_details"),
  v.literal("answer"),
  v.literal("approve"),
  v.literal("reject"),
  v.literal("execute"),
  v.literal("cancel"),
  v.literal("sandbox_provider_confirmed"),
  v.literal("error"),
  v.literal("replan"),
);

/** Matches `PlanStatus`. `executed` is rejected by `storeFundingPlan`. */
export const planStatus = v.union(
  v.literal("conditional"),
  v.literal("ready"),
  v.literal("infeasible"),
  v.literal("needs_approval"),
  v.literal("executed"),
);

/** Matches `ProviderName`. */
export const providerName = v.union(
  v.literal("claude"),
  v.literal("creao"),
  v.literal("nessie"),
  v.literal("crs"),
  v.literal("market"),
  v.literal("fhfa"),
  v.literal("auth0"),
);

/** Matches `ProviderRunStatus`. A start may only write `pending`. */
export const providerRunStatus = v.union(
  v.literal("pending"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("timed_out"),
);

/** Matches `ScenarioEventName`. */
export const scenarioEventName = v.union(
  v.literal("payroll_delayed"),
  v.literal("emergency_expense"),
  v.literal("reject_transfer"),
  v.literal("market_drop_25pct"),
);

/** Matches `DemoPersonaId`. */
export const demoPersonaId = v.union(v.literal("alex"), v.literal("jordan"));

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

/**
 * A funding plan plus the forecast the handler computed.
 * Money fields are cents. `status: "executed"` is stored only by a work-item
 * transition, never by `storeFundingPlan`.
 */
export const storedPlan = v.object({
  planId: v.string(),
  personaId: v.string(),
  version: v.number(),
  asOfDate: v.string(),
  obligationIds: v.array(v.string()),
  actions: v.array(fundingAction),
  status: planStatus,
  estimatedCostCents: v.union(v.number(), v.null()),
  costBreakdown: v.record(v.string(), v.number()),
  riskFlags: v.array(v.string()),
  explanationFacts: v.array(v.string()),
  assumptionIds: v.array(v.string()),
  forecastHash: v.string(),
  forecast: v.array(dailyForecast),
  createdAt: v.string(),
  contractSchemaVersion: v.string(),
});
