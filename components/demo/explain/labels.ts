/**
 * @module
 * Display labels for strategy reason codes.
 * The words are the status. Color is not the only signal.
 */
import type { StrategyReasonCode } from "@/lib/contracts";

/** Short label for a reason code. The code itself stays available to assistive tech. */
export const REASON_LABELS: Record<StrategyReasonCode, string> = {
  blocked_by_policy: "Blocked by policy",
  insufficient_liquidity: "Insufficient liquidity",
  settlement_too_late: "Settlement too late",
  unapproved_credit: "Unapproved credit",
  unfavorable_cost: "Unfavorable modeled cost",
  portfolio_risk: "Portfolio risk",
  insufficient_data: "Insufficient data",
};

/** Names for cost-breakdown keys the engine already uses. Unknown keys are shown as themselves. */
export const COST_LABELS: Record<string, string> = {
  forgone_savings_yield: "Forgone pre-tax savings yield",
  loan_interest: "Illustrative loan interest",
  capital_gains_tax: "Illustrative capital-gains tax",
  card_interest: "Revolving card interest",
  fees: "Transfer and trading fees",
  illustrative_tax: "Illustrative taxes",
  modeled_cash_cost: "Modeled cash cost",
};

/**
 * @param key - Cost component name from the server.
 * @returns A readable label. The cents stay on the figure, not in this string.
 * Side effects: none.
 */
export function costLabel(key: string): string {
  return COST_LABELS[key] ?? key.replaceAll("_", " ");
}
