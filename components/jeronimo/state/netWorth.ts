/**
 * @module
 * Balance sheet under the Jeronimo funding chart.
 *
 * Before uses the published node balances and the card balance owed before the
 * purchase. After uses the forecast's last checking and savings closings, the
 * holdings minus the published sale flows, and the card balance after the
 * issued statement is paid. Addition only. Tax is reported beside the sheet
 * because the engine prices it as a cost and does not withdraw it from cash.
 */
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { formatDisplayCents } from "@/components/jeronimo/motion/format";
import { explainLaterFunding } from "@/components/jeronimo/flow/laterFunding";
import { resolveCandidate } from "@/components/jeronimo/motion/truth";
import { plainTicker } from "@/components/jeronimo/state/plainCopy";

/** One named amount in the labeled equation. Cents are integers. */
export interface NetWorthLine {
  label: string;
  amountCents: number;
}

/** One side of the sheet. */
export interface NetWorthSide {
  assets: NetWorthLine[];
  /** Sum of `assets`, in cents. */
  assetsCents: number;
  /** Card balance owed, in cents. */
  liabilityCents: number;
  /** `assetsCents - liabilityCents`. */
  netCents: number;
  /** `Checking $450 + … = assets $19,550. Card owed $900. Net worth $18,650.` */
  text: string;
}

/** Before and after the recommended plan. */
export interface NetWorthReport {
  before: NetWorthSide;
  /** Null when the engine did not publish a `withPlan` forecast. */
  after: NetWorthSide | null;
  /**
   * Events that move net worth. Positive cents leave. A paycheck is negative.
   * Paying the issued card statement is omitted: cash and the liability fall together.
   */
  change: NetWorthLine[];
  /** Sum of `change`, in cents. */
  changeCents: number;
  /**
   * True when `before.netCents - after.netCents` equals `changeCents`.
   * False when there is no after side, or the published forecast does not tie.
   */
  reconciled: boolean;
  /** Published capital-gains tax, in cents. Null when the engine did not publish it. */
  modeledTaxCents: number | null;
  /** Sentence for the change and the tax. Empty when there is no after side. */
  changeText: string;
}

/** Card facts that are not on the diagram node. Amounts are cents, before the purchase. */
export interface CardTerms {
  /** Everything owed today, before the dinner. */
  owedCents: number;
  /** Issued statement included in `owedCents`. */
  issuedStatementCents: number;
}

/**
 * Builds the before-and-after sheet from one analysis.
 *
 * @param analysis - Published analysis. Node balances and the forecast are cents.
 * @param card - Card owed and the issued statement, before the purchase. Cents.
 * @returns The sheet. `after` is null when `withPlan` is empty. `reconciled` is
 *   false in that case, and also when the forecast does not match the published events.
 * Side effects: none.
 */
export function netWorthReport(analysis: FundingAnalysis, card: CardTerms): NetWorthReport {
  const before = beforeSide(analysis, card.owedCents);
  const candidate = resolveCandidate(analysis);
  const last = analysis.timeline.withPlan.at(-1) ?? null;
  const modeledTaxCents = candidate?.costs.combinedTaxCents ?? null;
  if (!candidate || !last || analysis.status === "infeasible") {
    return {
      before,
      after: null,
      change: [],
      changeCents: 0,
      reconciled: false,
      modeledTaxCents,
      changeText: "",
    };
  }
  const sold = new Map<string, number>();
  for (const flow of candidate.flows) {
    if (flow.amountCents <= 0) continue;
    sold.set(flow.fromNode, (sold.get(flow.fromNode) ?? 0) + flow.amountCents);
  }
  const assets: NetWorthLine[] = [
    { label: "Checking", amountCents: last.checkingClosingCents },
    { label: "Savings", amountCents: last.savingsClosingCents },
  ];
  for (const node of analysis.nodes) {
    if (node.kind !== "holding") continue;
    assets.push({
      label: plainTicker(node.label),
      amountCents: node.balanceCents - (sold.get(node.id) ?? 0),
    });
  }
  const later = explainLaterFunding(
    analysis,
    candidate.flows.filter((flow) => flow.phase === "later"),
  );
  const statementPaid =
    later.balanced && later.extras.some((extra) => extra.amountCents === card.issuedStatementCents);
  const liabilityCents = statementPaid
    ? card.owedCents - card.issuedStatementCents
    : card.owedCents;
  const after = side(assets, liabilityCents, "After the plan");
  const change = changeLines(analysis, last.date, later.extras);
  const changeCents = change.reduce((sum, line) => sum + line.amountCents, 0);
  const reconciled = before.netCents - after.netCents === changeCents;
  return {
    before,
    after,
    change,
    changeCents,
    reconciled,
    modeledTaxCents,
    changeText: changeSentence(change, modeledTaxCents, reconciled),
  };
}

function beforeSide(analysis: FundingAnalysis, owedCents: number): NetWorthSide {
  const assets: NetWorthLine[] = [];
  for (const node of analysis.nodes) {
    if (node.kind === "checking" || node.kind === "savings") {
      assets.push({ label: node.label, amountCents: node.balanceCents });
    }
  }
  for (const node of analysis.nodes) {
    if (node.kind !== "holding") continue;
    assets.push({ label: plainTicker(node.label), amountCents: node.balanceCents });
  }
  return side(assets, owedCents, "Before");
}

function side(assets: NetWorthLine[], liabilityCents: number, when: string): NetWorthSide {
  const assetsCents = assets.reduce((sum, line) => sum + line.amountCents, 0);
  const netCents = assetsCents - liabilityCents;
  const equation = assets
    .map((line) => `${line.label} ${formatDisplayCents(line.amountCents)}`)
    .join(" + ");
  return {
    assets,
    assetsCents,
    liabilityCents,
    netCents,
    text: `${when}: ${equation} = assets ${formatDisplayCents(assetsCents)}. Card owed ${formatDisplayCents(liabilityCents)}. Net worth ${formatDisplayCents(netCents)}.`,
  };
}

function changeLines(
  analysis: FundingAnalysis,
  lastDate: string,
  extras: readonly { label: string; amountCents: number }[],
): NetWorthLine[] {
  const lines: NetWorthLine[] = [{ label: "dinner", amountCents: analysis.purchaseAmountCents }];
  for (const marker of analysis.timeline.markers) {
    if (marker.date > lastDate) continue;
    if (marker.kind === "bill")
      lines.push({ label: marker.label, amountCents: marker.amountCents });
  }
  for (const extra of extras) {
    if (extra.amountCents < 0) lines.push({ label: extra.label, amountCents: extra.amountCents });
  }
  return lines;
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function changeSentence(
  change: readonly NetWorthLine[],
  modeledTaxCents: number | null,
  reconciled: boolean,
): string {
  const spent = change.filter((line) => line.amountCents > 0);
  const received = change.filter((line) => line.amountCents < 0);
  const spentText = joinAnd(
    spent.map((line) => `the ${formatDisplayCents(line.amountCents)} ${line.label}`),
  );
  const receivedText = joinAnd(
    received.map((line) => `the ${formatDisplayCents(-line.amountCents)} ${line.label}`),
  );
  const tie = reconciled
    ? `The difference is ${spentText}${receivedText ? `, minus ${receivedText}` : ""}.`
    : "The published forecast does not tie to those events.";
  const tax =
    modeledTaxCents === null
      ? ""
      : ` Modeled tax ${formatDisplayCents(modeledTaxCents)} is not subtracted here.`;
  return `${tie}${tax}`;
}
