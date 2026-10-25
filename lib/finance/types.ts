/**
 * @module
 * Inputs the engine accepts beyond the stored funding contract.
 *
 * `ProjectionInput` stays a finance-local type. Money fields are still the
 * contract's cents. Holdings, properties, and hypothetical facilities are
 * optional so a cash-only snapshot does not have to invent empty portfolios,
 * and `normalizeSnapshot` fills those empties before any math runs.
 */
import type {
  FinancialAccount,
  FundingAction,
  Holding,
  HorizonDays,
  AssetPolicy,
  HypotheticalFacility,
  Inflow,
  IsoDate,
  Obligation,
  Policy,
  Property,
  Transaction,
} from "@/lib/contracts";

/**
 * Slice of a snapshot the projector is allowed to see.
 * Opening balances live on the accounts. `transactions` may be empty.
 */
export interface ProjectionInput {
  asOfDate: IsoDate;
  horizonDays: HorizonDays;
  accounts: readonly FinancialAccount[];
  obligations: readonly Obligation[];
  inflows: readonly Inflow[];
  policy: Policy;
  /** Booked history. Empty is valid. Rows on or before `asOfDate` are already in the balances. */
  transactions: readonly Transaction[];
  /** Positions used for specific-lot sales. Omitted means there is nothing to sell. */
  holdings?: readonly Holding[];
  /**
   * Confirmed asset restrictions. Omitted or empty keeps the pre-guardrail plan.
   * The forecast hash includes them only when the array is non-empty.
   */
  assetPolicies?: readonly AssetPolicy[];
  /** Property rows. Equity is reported and then excluded from funding. */
  properties?: readonly Property[];
  /** Educational facilities. They are excluded, never drawn. */
  hypotheticalFacilities?: readonly HypotheticalFacility[];
  /**
   * Settlements to apply. Omitted means "show the world before a new plan".
   * The optimizer passes the candidate's actions here.
   */
  plannedActions?: readonly FundingAction[];
  /**
   * Which lane fills `checkingClosingCents` and `savingsClosingCents`.
   * `policyBreaches` follows this lane. The other lane is still computed.
   */
  explainedLane?: "protected" | "conditional";
  /**
   * Obligation id → payment date. The optimizer sets these when a strategy
   * pays a revolving card before its buffered due date. Callers may also pass
   * them so a forecast matches the plan that produced the overrides.
   */
  paymentDateOverrides?: Readonly<Record<string, IsoDate>>;
}

/**
 * Knobs that correspond to `POST /api/plan`. Amounts are cents.
 * `createdAt` is the plan timestamp. When omitted, the engine uses
 * `asOfDate` at 00:00:00.000Z and does not read the wall clock.
 */
export interface OptimizeInput extends ProjectionInput {
  obligationIds: readonly string[];
  override?: {
    purchaseAmountCents?: number;
    purchaseDueOn?: IsoDate;
    repaymentMonths?: number;
    checkingFloorCents?: number;
    savingsFloorCents?: number;
  };
  /**
   * When set, sale proceeds and collateral marks are haircut by this ratio
   * before planning. `0.25` is the Capital Studio stress button. The line's
   * 25% covenant still applies when this is omitted.
   */
  stressMarketDrop?: number;
  /** ISO-8601 timestamp stored on the plan. Not an input to the forecast hash. */
  createdAt?: string;
}

/** A snapshot with the optional arrays filled in and overrides applied. */
export interface EngineSnapshot {
  asOfDate: IsoDate;
  horizonDays: HorizonDays;
  accounts: readonly FinancialAccount[];
  obligations: readonly Obligation[];
  inflows: readonly Inflow[];
  policy: Policy;
  transactions: readonly Transaction[];
  holdings: readonly Holding[];
  /** Empty when the caller did not pass restrictions. */
  assetPolicies: readonly AssetPolicy[];
  properties: readonly Property[];
  hypotheticalFacilities: readonly HypotheticalFacility[];
  obligationIds: readonly string[];
  personaId: string;
  createdAt: string;
  repaymentMonths: number;
  /** `0` when the caller did not request a pricing stress. */
  stressMarketDrop: number;
  plannedActions: readonly FundingAction[];
  explainedLane: "protected" | "conditional";
  paymentDateOverrides: Readonly<Record<string, IsoDate>>;
}
