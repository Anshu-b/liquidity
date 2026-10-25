/**
 * @module
 * Explains the later-flow total from published markers.
 * The sum is not recomputed from a new forecast. A line is included only when
 * the statement plus those lines equals the later flows.
 */
import type { FundingAnalysis, FundingFlow } from "@/lib/contracts/fundingAnalysis";

/** One published amount that is not the purchase statement. Negative cents offset the total. */
export interface LaterFundingExtra {
  /** Marker label, such as `Rent` or `Paycheck`. */
  label: string;
  /** Signed cents. A paycheck that funds the bills is negative. */
  amountCents: number;
}

/** The later-flow total split into the purchase statement and the extras that reconcile it. */
export interface LaterFundingAccount {
  /** Sum of the later-phase flows, in cents. */
  totalCents: number;
  /** Purchase statement, in cents. This is the marker whose amount equals the purchase. */
  statementCents: number;
  /** Published bills, other statements, and a paycheck offset. */
  extras: LaterFundingExtra[];
  /**
   * True when `statementCents` plus the signed extras equals `totalCents`.
   * False means the published markers do not explain the flows, and the screen should not invent a remainder.
   */
  balanced: boolean;
}

/**
 * Splits the later flows into the purchase statement and the other published markers.
 *
 * @param analysis - The published analysis. Marker amounts are cents.
 * @param laterFlows - Later-phase flows, drawn or listed as chips. Checkout flows are not included.
 * @returns The statement, the extras, and whether they add up to the later total.
 *   A paycheck is included only when subtracting it makes the identity hold, which is when it arrives
 *   in time to fund the bills. When the markers cannot explain the total, `balanced` is false and
 *   `extras` is empty.
 * Side effects: none.
 */
export function explainLaterFunding(
  analysis: FundingAnalysis,
  laterFlows: readonly FundingFlow[],
): LaterFundingAccount {
  const totalCents = laterFlows.reduce((sum, flow) => sum + flow.amountCents, 0);
  const purchase = analysis.purchaseAmountCents;
  const statement = analysis.timeline.markers.find(
    (marker) => marker.kind === "statement" && marker.amountCents === purchase,
  );
  const statementCents = statement?.amountCents ?? purchase;
  const others = analysis.timeline.markers.filter(
    (marker) =>
      (marker.kind === "bill" || marker.kind === "statement") && marker.amountCents !== purchase,
  );
  const paychecks = analysis.timeline.markers.filter((marker) => marker.kind === "paycheck");
  const otherLines = others.map((marker) => ({
    label: marker.label,
    amountCents: marker.amountCents,
  }));
  const paycheckLines = paychecks.map((marker) => ({
    label: marker.label,
    amountCents: -marker.amountCents,
  }));
  const withPaycheck = [...otherLines, ...paycheckLines];
  const candidates = [withPaycheck, otherLines, [] as LaterFundingExtra[]];
  const match = candidates.find((lines) => statementCents + signedSum(lines) === totalCents);
  if (!match) {
    return { totalCents, statementCents, extras: [], balanced: false };
  }
  return { totalCents, statementCents, extras: match, balanced: true };
}

function signedSum(lines: readonly LaterFundingExtra[]): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0);
}
