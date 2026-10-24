/**
 * @module
 * Incremental cash-cost model.
 *
 * Include illustrative loan interest, forgone pre-tax savings yield, card
 * interest on a revolving balance, and estimated capital-gains tax. Do not add
 * speculative investment returns. A net capital loss reduces tax to zero and
 * does not become a refund. Risk flags are separate from the cost.
 */
import type { AnnualRate, Cents, FundingAction } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { DEFAULT_COST_ASSUMPTIONS, type CostAssumptions } from "@/lib/finance/assumptions";
import { applyRatio, forgoneYieldCents, simpleInterestCents } from "@/lib/finance/money";

/** Named components of `FundingPlan.costBreakdown`. Values are cents. */
export interface CostBreakdown {
  totalCents: Cents | null;
  components: Record<string, Cents>;
  riskFlags: string[];
}

/** One savings transfer's opportunity cost. */
export interface YieldLeg {
  actionId: string;
  principalCents: number;
  apy: AnnualRate;
  days: number;
}

/** One draw's illustrative interest. */
export interface InterestLeg {
  actionId: string;
  principalCents: number;
  annualRate: AnnualRate;
  days: number;
}

/** Realized gain on one simulated sale, before the tax rate. */
export interface GainLeg {
  actionId: string;
  gainCents: number;
  longTerm: boolean;
}

/**
 * Extra pricing the action list does not carry.
 * Draw interest uses each leg's own day count. For Jordan that is
 * `repaymentMonths × 30` (180), not the 60-day funding horizon.
 */
export interface CostContext {
  yields?: readonly YieldLeg[];
  interest?: readonly InterestLeg[];
  gains?: readonly GainLeg[];
  /** Simple interest on a revolving card balance until it is paid. Zero under an active grace period. */
  cardInterestCents?: number;
  assumptions?: CostAssumptions;
  /** When true, `totalCents` is null so an infeasible candidate is not shown as a working cost. */
  infeasible?: boolean;
}

/**
 * Sums modeled cash cost for one candidate.
 * Long-term and short-term gains are taxed in separate buckets. A loss offsets
 * gains only inside its own bucket. A negative bucket contributes $0, not a refund.
 *
 * @param _actions - Actions in the candidate. Pricing comes from `context` because an action does not carry basis or APR.
 * @param _horizonDays - Comparison window retained for the public signature. Per-leg day counts live on the context.
 * @param context - Yield, interest, and gain legs. Omitted means a zero cost.
 * @returns The modeled cash cost. `totalCents` is null when `context.infeasible` is set.
 * Side effects: none.
 */
export function estimateCashCost(
  _actions: readonly FundingAction[],
  _horizonDays: number,
  context: CostContext = {},
): CostBreakdown {
  const assumptions = context.assumptions ?? DEFAULT_COST_ASSUMPTIONS;
  const components: Record<string, Cents> = {};
  const riskFlags: string[] = [];

  const yields = context.yields ?? [];
  if (yields.length > 0) {
    const yieldTotal = yields.reduce(
      (sum, leg) => sum + forgoneYieldCents(cents(leg.principalCents), leg.apy, leg.days),
      0,
    );
    components.forgone_savings_yield = cents(yieldTotal);
  }

  const interestLegs = context.interest ?? [];
  if (interestLegs.length > 0) {
    let interestTotal = 0;
    for (const leg of interestLegs) {
      if (leg.days <= 0) {
        riskFlags.push("no_repayment_source");
        continue;
      }
      interestTotal += simpleInterestCents(cents(leg.principalCents), leg.annualRate, leg.days);
    }
    components.loan_interest = cents(interestTotal);
  }

  const gains = context.gains ?? [];
  if (gains.length > 0) {
    const longTerm = gains
      .filter((leg) => leg.longTerm)
      .reduce((sum, leg) => sum + leg.gainCents, 0);
    const shortTerm = gains
      .filter((leg) => !leg.longTerm)
      .reduce((sum, leg) => sum + leg.gainCents, 0);
    const longTax = longTerm > 0 ? applyRatio(longTerm, assumptions.longTermCapitalGainsRate) : 0;
    const shortTax =
      shortTerm > 0 ? applyRatio(shortTerm, assumptions.shortTermCapitalGainsRate) : 0;
    components.capital_gains_tax = cents(longTax + shortTax);
    if (longTerm < 0 || shortTerm < 0) {
      riskFlags.push("loss_is_not_a_cash_refund");
    }
  }

  if (context.cardInterestCents !== undefined && context.cardInterestCents !== 0) {
    components.card_interest = cents(context.cardInterestCents);
  }

  const total = Object.values(components).reduce((sum, part) => sum + part, 0);
  return {
    totalCents: context.infeasible ? null : cents(total),
    components,
    riskFlags,
  };
}
