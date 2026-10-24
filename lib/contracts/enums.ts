/**
 * @module
 * Closed sets of string discriminants used across the domain.
 *
 * These arrays are the source for both the TypeScript union and the Zod enum.
 * Adding a value is a contract change: update fixtures, Convex validators, and
 * `docs/CONTRACTS.md` in the same pull request.
 */
import { z } from "zod";

/** Where a number came from. `scenario` is authored fiction and is never a live API response. */
export const DATA_ORIGINS = [
  "scenario",
  "manual_demo",
  "nessie_sandbox",
  "crs_test",
  "public_market_data",
  "fhfa_index",
] as const;
export const dataOriginSchema = z.enum(DATA_ORIGINS);
/** See `DATA_ORIGINS`. */
export type DataOrigin = z.infer<typeof dataOriginSchema>;

/**
 * How much trust a reader should place in a value.
 * `confirmed` has been observed. `expected` is a forecast input such as unpaid payroll.
 * `estimated` is a modeled assumption. `stale` is an old real observation.
 * `unavailable` means the product must not invent a replacement and label it live.
 */
export const VERIFICATIONS = [
  "confirmed",
  "expected",
  "estimated",
  "stale",
  "unavailable",
] as const;
export const verificationSchema = z.enum(VERIFICATIONS);
/** See `VERIFICATIONS`. */
export type Verification = z.infer<typeof verificationSchema>;

/** Instruments the projector and the valuation helpers understand. */
export const ASSET_KINDS = [
  "checking",
  "savings",
  "brokerage",
  "stock",
  "etf",
  "bond",
  "crypto",
  "property",
] as const;
export const assetKindSchema = z.enum(ASSET_KINDS);
/** See `ASSET_KINDS`. */
export type AssetKind = z.infer<typeof assetKindSchema>;

/**
 * Account rows. Superset of `AssetKind` plus liabilities.
 * A credit card is not an asset kind: its balances are amounts owed.
 */
export const ACCOUNT_KINDS = [...ASSET_KINDS, "credit_card", "line_of_credit", "mortgage"] as const;
export const accountKindSchema = z.enum(ACCOUNT_KINDS);
/** See `ACCOUNT_KINDS`. */
export type AccountKind = z.infer<typeof accountKindSchema>;

/** What a holding row is allowed to contain. Cash accounts do not have holdings. */
export const HOLDING_KINDS = ["stock", "etf", "bond", "crypto"] as const;
export const holdingKindSchema = z.enum(HOLDING_KINDS);
/** See `HOLDING_KINDS`. */
export type HoldingKind = z.infer<typeof holdingKindSchema>;

/**
 * A way a plan can raise or move money.
 * `hypothetical_*` values are educational comparisons. They must not satisfy a
 * due-date feasibility constraint. An already-approved fictional securities
 * line uses `existing_credit_line`, not `hypothetical_sbloc`.
 */
export const FUNDING_KINDS = [
  "checking_cash",
  "savings_transfer",
  "sell_security",
  "sell_crypto",
  "existing_credit_line",
  "existing_heloc",
  "hypothetical_heloc",
  "hypothetical_sbloc",
] as const;
export const fundingKindSchema = z.enum(FUNDING_KINDS);
/** See `FUNDING_KINDS`. */
export type FundingKind = z.infer<typeof fundingKindSchema>;

/** Why cash is scheduled to leave. A credit-card statement is the statement balance, not new swipes. */
export const OBLIGATION_KINDS = [
  "rent",
  "credit_card_statement",
  "utility",
  "purchase",
  "invoice",
] as const;
export const obligationKindSchema = z.enum(OBLIGATION_KINDS);
/** See `OBLIGATION_KINDS`. */
export type ObligationKind = z.infer<typeof obligationKindSchema>;

/**
 * Who caused a transition or audit event.
 * `user` is the person at the keyboard. `gateway` is server code.
 * `claude` and `creao` are model agents and cannot approve or execute.
 */
export const ACTORS = ["system", "user", "claude", "creao", "gateway", "provider"] as const;
export const actorSchema = z.enum(ACTORS);
/** See `ACTORS`. */
export type Actor = z.infer<typeof actorSchema>;

/**
 * Permissioned lifecycle of one piece of financial work.
 * Terminal states are `POSTED`, `REJECTED`, `FAILED`, and `CANCELLED`.
 * `REJECTED` and `FAILED` can return to `PROPOSED` only through `replan`,
 * which must attach a new plan version rather than edit history.
 */
export const WORK_STATES = [
  "NEW",
  "PROPOSED",
  "NEEDS_INFO",
  "APPROVED",
  "EXECUTING",
  "POSTED",
  "REJECTED",
  "FAILED",
  "CANCELLED",
] as const;
export const workStateSchema = z.enum(WORK_STATES);
/** See `WORK_STATES`. */
export type WorkState = z.infer<typeof workStateSchema>;

/**
 * Commands that move a work item. The legal (state, command, actor) triples
 * live in `LEGAL_WORK_TRANSITIONS`, not in this list alone.
 */
export const WORK_COMMANDS = [
  "propose",
  "request_details",
  "answer",
  "approve",
  "reject",
  "execute",
  "cancel",
  "sandbox_provider_confirmed",
  "error",
  "replan",
] as const;
export const workCommandSchema = z.enum(WORK_COMMANDS);
/** See `WORK_COMMANDS`. */
export type WorkCommand = z.infer<typeof workCommandSchema>;

/**
 * Which credit product a liability account represents.
 * Required to tell Jordan's existing securities-backed line from a card or a HELOC.
 * Absent on cash accounts.
 */
export const CREDIT_FACILITIES = ["credit_card", "sbloc", "heloc", "other"] as const;
export const creditFacilitySchema = z.enum(CREDIT_FACILITIES);
/** See `CREDIT_FACILITIES`. */
export type CreditFacility = z.infer<typeof creditFacilitySchema>;

/** How a property value was produced. `fhfa_ratio` is legal only with sourced index points. */
export const VALUATION_METHODS = ["manual", "fhfa_ratio", "scenario_assumption"] as const;
export const valuationMethodSchema = z.enum(VALUATION_METHODS);
/** See `VALUATION_METHODS`. */
export type ValuationMethod = z.infer<typeof valuationMethodSchema>;

/** Lifecycle of a stored funding plan. `conditional` still depends on an unconfirmed inflow. */
export const PLAN_STATUSES = [
  "conditional",
  "ready",
  "infeasible",
  "needs_approval",
  "executed",
] as const;
export const planStatusSchema = z.enum(PLAN_STATUSES);
/** See `PLAN_STATUSES`. */
export type PlanStatus = z.infer<typeof planStatusSchema>;

/** Whether an obligation has been paid in the scenario ledger. */
export const OBLIGATION_STATUSES = ["upcoming", "projected", "paid"] as const;
export const obligationStatusSchema = z.enum(OBLIGATION_STATUSES);
/** See `OBLIGATION_STATUSES`. */
export type ObligationStatus = z.infer<typeof obligationStatusSchema>;

/**
 * Ledger entry kind.
 * `transfer` moves value between asset accounts and its legs sum to zero.
 * `card_payment` reduces cash and reduces a liability; those two legs are not
 * consumption and must not be summed into spending.
 */
export const TRANSACTION_KINDS = [
  "transfer",
  "card_payment",
  "income",
  "expense",
  "adjustment",
] as const;
export const transactionKindSchema = z.enum(TRANSACTION_KINDS);
/** See `TRANSACTION_KINDS`. */
export type TransactionKind = z.infer<typeof transactionKindSchema>;

/** Named baselines the benchmark compares against the optimizer. Not funding kinds. */
export const BASELINE_IDS = ["checking_only", "checking_then_savings", "fixed_due_date"] as const;
export const baselineIdSchema = z.enum(BASELINE_IDS);
/** See `BASELINE_IDS`. */
export type BaselineId = z.infer<typeof baselineIdSchema>;

/** Sponsor and data providers that have an adapter interface. */
export const PROVIDER_NAMES = [
  "claude",
  "creao",
  "nessie",
  "crs",
  "market",
  "fhfa",
  "auth0",
] as const;
export const providerNameSchema = z.enum(PROVIDER_NAMES);
/** See `PROVIDER_NAMES`. */
export type ProviderName = z.infer<typeof providerNameSchema>;

/**
 * Whether an adapter result came from a sponsor call or from the offline fixture.
 * This is not the financial `Provenance` object. A fixture result must not be
 * shown as a live sponsor response.
 */
export const RESPONSE_PROVENANCES = ["live", "fixture"] as const;
export const responseProvenanceSchema = z.enum(RESPONSE_PROVENANCES);
/** See `RESPONSE_PROVENANCES`. */
export type ResponseProvenance = z.infer<typeof responseProvenanceSchema>;

/** Coarse health shown in the UI. `not_configured` is the scaffold default. */
export const PROVIDER_CONNECTION_STATUSES = [
  "connected",
  "not_configured",
  "degraded",
  "failed",
] as const;
export const providerConnectionStatusSchema = z.enum(PROVIDER_CONNECTION_STATUSES);
/** See `PROVIDER_CONNECTION_STATUSES`. */
export type ProviderConnectionStatus = z.infer<typeof providerConnectionStatusSchema>;

/** Lifecycle of one outbound provider attempt. */
export const PROVIDER_RUN_STATUSES = ["pending", "completed", "failed", "timed_out"] as const;
export const providerRunStatusSchema = z.enum(PROVIDER_RUN_STATUSES);
/** See `PROVIDER_RUN_STATUSES`. */
export type ProviderRunStatus = z.infer<typeof providerRunStatusSchema>;

/**
 * Scenario events the demo can inject.
 * Test-only personas cannot be selected, and an event that does not apply to
 * the active persona is rejected by the handler rather than ignored.
 */
export const SCENARIO_EVENTS = [
  "payroll_delayed",
  "emergency_expense",
  "reject_transfer",
  "market_drop_25pct",
] as const;
export const scenarioEventSchema = z.enum(SCENARIO_EVENTS);
/** See `SCENARIO_EVENTS`. */
export type ScenarioEventName = z.infer<typeof scenarioEventSchema>;

/** Persona ids the public demo session endpoint is allowed to clone. */
export const DEMO_PERSONA_IDS = ["alex", "jordan"] as const;
export const demoPersonaIdSchema = z.enum(DEMO_PERSONA_IDS);
/**
 * Public demo persona. `T01` and the other test-only ids are not members.
 * Handlers must reject anything outside this union instead of coercing it.
 */
export type DemoPersonaId = z.infer<typeof demoPersonaIdSchema>;

/** Horizons the plan endpoint accepts. 60 days is Autopilot; 180 is the loan comparison. */
export const HORIZON_DAYS = [60, 180] as const;
export const horizonDaysSchema = z.union([z.literal(60), z.literal(180)]);
/** See `HORIZON_DAYS`. */
export type HorizonDays = z.infer<typeof horizonDaysSchema>;

/**
 * Actions a browser may name on `POST /api/actions`.
 * `execute` is part of the wire contract so the server can answer 403.
 * A browser-origin `execute` is never honored. Only the trusted gateway may execute.
 */
export const PUBLIC_ACTION_NAMES = ["approve", "reject", "execute", "cancel"] as const;
export const publicActionNameSchema = z.enum(PUBLIC_ACTION_NAMES);
/** See `PUBLIC_ACTION_NAMES`. */
export type PublicActionName = z.infer<typeof publicActionNameSchema>;
