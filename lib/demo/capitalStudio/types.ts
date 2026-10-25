/**
 * @module
 * View model for Ishayu's Capital Studio. The seed id remains `jordan`.
 *
 * The browser renders this and does not import the finance engine. Amounts are
 * integer cents. A strategy with `funded: false` must not be drawn as if it
 * raised the goal.
 */

/** Where a proposed dollar comes from. */
export type StudioSourceKind = "checking" | "savings" | "crypto" | "security" | "credit";

/** How a 25% stress run compares with the same locks and today's marks. */
export type StudioStressOutcome = "off" | "reranked" | "informational";

/** One proposed funding slice inside a strategy. */
export interface StudioSource {
  /** Funding action id. */
  id: string;
  /** Account, lot, or facility id from the engine action. */
  sourceId: string;
  /** Holding symbol when the slice is a sale. Null for cash and the line. */
  symbol: string | null;
  /** Plain name, such as "Checking" or "Tech stock, lot B (stock)". */
  label: string;
  kind: StudioSourceKind;
  /**
   * One sentence of context for a lone source, such as the rate and borrowing room.
   * Null when this slice has nothing extra to say. The diagram shows it only for a single source.
   */
  context: string | null;
  /** Proposed amount in integer cents. */
  amountCents: number;
  /** `YYYY-MM-DD` settlement date from the action. */
  settlesOn: string;
  /** Plain settlement sentence. */
  settlement: string;
  /** This slice's illustrative tax, in cents. Null when the slice is not a sale. */
  taxCents: number | null;
  /** Realized gain for this slice, in cents. Null when it is not a sale. */
  gainCents: number | null;
  /** Plain risk sentences. Empty when the slice adds no extra risk note. */
  risks: string[];
}

/** One enumerated strategy, in the engine's order. */
export interface StudioStrategy {
  /** Plan id from `optimizeFunding`. */
  id: string;
  /** Scheduler spec id, without the persona prefix or fingerprint. */
  specId: string;
  /** True for the engine's chosen plan. */
  recommended: boolean;
  /**
   * True only when the plan status can fund and the actions cover the goal.
   * Infeasible plans stay false even if they list a partial amount.
   */
  funded: boolean;
  /** Engine plan status. */
  status: string;
  /** Modeled incremental cash cost, in cents. Null when the engine withheld a cost. */
  costCents: number | null;
  /** Illustrative tax inside the cost, in cents. Null when the plan does not sell. */
  taxCents: number | null;
  /** Illustrative interest inside the cost, in cents. Null when the plan does not borrow. */
  interestCents: number | null;
  /** Short name for the card. */
  title: string;
  /** Plain-English difference. Built from the plan's actions and cost lines. */
  tradeoff: string;
  sources: StudioSource[];
  /** Sum of action amounts, in cents. */
  raisedCents: number;
  /** Goal minus raised, floored at 0. */
  shortfallCents: number;
  /** True when this spec's actions match the unstressed run. */
  unchangedUnderStress: boolean;
  /** True when a funded borrowing plan is being shown under the stress. */
  riskierUnderStress: boolean;
}

/** A lot the overlay can show, whether or not this strategy sells it. */
export interface StudioLotRow {
  lotId: string;
  symbol: string;
  /** Full position mark, in cents. */
  positionCents: number;
  /** Full remaining basis, in cents. */
  basisCents: number;
  /** Proceeds this strategy sells. Null when the lot is not in the proposal. */
  soldCents: number | null;
  /** Illustrative tax on the sold slice. Null when it is not sold. */
  taxCents: number | null;
  /** Realized gain on the sold slice. Null when it is not sold. */
  gainCents: number | null;
  longTerm: boolean | null;
}

/** Condensed balance in the snapshot strip. */
export interface StudioSnapshotRow {
  id: string;
  label: string;
  /** Integer cents, or null when the row is a disclosure rather than a balance. */
  amountCents: number | null;
  note: string;
}

/** Read-only studio payload. */
export interface StudioView {
  /** Echo of the client request id, or the id the route generated. */
  requestId: string;
  question: string;
  personaName: string;
  /** Scenario date in plain English. No timezone shift. */
  asOfLabel: string;
  goalCents: number;
  goalDueLabel: string;
  /** Always states that the picture is a proposal. */
  proposedNote: string;
  snapshot: StudioSnapshotRow[];
  /** Protected-lane figure. Null when the engine does not publish one. */
  safeToSpendCents: number | null;
  safeToSpendNote: string;
  /** Exclusion sentence for the hypothetical home-equity line. */
  helocDisclosure: string;
  property: {
    valueCents: number | null;
    equityCents: number | null;
    note: string;
  };
  /** Every enumerated plan, engine order. Includes plans that do not fund. */
  strategies: StudioStrategy[];
  /** Spec ids of the recommendation and at most two funded alternatives. */
  featuredSpecIds: string[];
  /** Lot rows for the recommended plan's book. The same rows apply to every strategy; sold amounts are per strategy via `strategies`. */
  lots: StudioLotRow[];
  stress: {
    active: boolean;
    outcome: StudioStressOutcome;
    securitiesBeforeCents: number;
    securitiesAfterCents: number;
    capacityBeforeCents: number;
    capacityAfterCents: number;
    note: string;
  };
  protection: {
    symbols: string[];
    recommendedChanged: boolean;
    /** Null when nothing is locked. */
    message: string | null;
  };
  /** Instruments and mixes the engine refused or could not finish. */
  rejected: { id: string; label: string; reason: string }[];
  borrowingNote: string;
  concentrationNote: string;
  volatilityNote: string;
  provenance: string[];
  /** Holdings a later control can lock. */
  holdings: { symbol: string; label: string; amountCents: number }[];
}
