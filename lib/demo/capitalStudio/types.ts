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

/** One investment marked before and after the 25% price haircut. Amounts are integer cents. */
export interface StudioInvestmentMark {
  /** Lot id. */
  id: string;
  /** Plain name, such as "Tech stock, lot B (stock)". */
  label: string;
  /** Mark with no shock, in cents. */
  beforeCents: number;
  /** Mark after `applyRatio` of the unit price by `0.75`, in cents. */
  afterCents: number;
}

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
  /** Realized gain for this slice, in cents. Null when it is not a sale. Negative is a loss. */
  gainCents: number | null;
  /** True when the sold lot is long-term. Null when this slice is not a sale. */
  longTerm: boolean | null;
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
  /**
   * One short card line: borrowed versus sold, or the tax on a sale.
   * Empty when the card's borrow summary already says the whole story.
   */
  explanation: string;
  sources: StudioSource[];
  /** Sum of action amounts, in cents. */
  raisedCents: number;
  /** Goal minus raised, floored at 0. */
  shortfallCents: number;
  /** True when this spec's actions match the unstressed run. */
  unchangedUnderStress: boolean;
  /** True when a funded borrowing plan is being shown under the stress. */
  riskierUnderStress: boolean;
  /**
   * Present when this plan draws the securities line.
   * Interest is the engine's simple-interest cent. Null when the plan does not borrow.
   */
  borrowing: StudioBorrowing | null;
}

/**
 * How a draw is priced. Amounts are integer cents. The rate is a decimal APR.
 * `interestCents` is `simpleInterestCents(principal, annualRate, days)`.
 */
export interface StudioBorrowing {
  /** Amount drawn, in cents. */
  principalCents: number;
  /** Decimal APR. `0.095` is 9.5%. */
  annualRate: number;
  /** Accrual days in the comparison window. */
  days: number;
  /** `days / 30` when the engine uses 30-day months. */
  months: number;
  /** Illustrative simple interest, in cents. Matches the plan's loan-interest line. */
  interestCents: number;
  /** Term, simple interest, and the repayment fact, in one or two sentences. */
  summary: string;
  /** The worked equation, including the rounded cent. */
  formula: string;
  /** What the engine does, and does not do, about paying the draw back. */
  repayment: string;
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

/** One asset the diagram always draws, whether or not the selected plan uses it. */
export interface StudioDiagramNode {
  /** Account, lot, or property id. Matches `StudioSource.sourceId` when a plan draws it. */
  id: string;
  /** Plain name, such as "Checking" or "Tech stock, lot B (stock)". */
  label: string;
  kind: StudioSourceKind | "equity";
  /** Asset size in integer cents. Not the flow. A flow comes from the selected plan. */
  balanceCents: number;
  /**
   * Why this asset sits out when the selected plan does not draw it.
   * Examples: "reserve stays put", "not used", "protected", "borrowing is off".
   */
  idleReason: string;
  /** Holding symbol when this node is a lot. Null for cash, the line, and the home. */
  symbol: string | null;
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
  /**
   * The sentence under the question. Built from this run's plans.
   * It names the loan, the sale, or the drop the engine actually chose.
   */
  narrative: string;
  /** Approval and the unpaid tuition. It does not say a plan was executed. */
  approvalNote: string;
  /** True when this run disallowed borrowing. */
  excludeBorrowing: boolean;
  /** Every asset, in diagram order. Unused nodes stay in the list. */
  diagram: StudioDiagramNode[];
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
    /** Every investment lot, calm mark then the 25% haircut. */
    investments: StudioInvestmentMark[];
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
