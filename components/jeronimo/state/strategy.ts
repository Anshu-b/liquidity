/**
 * @module
 * Final-strategy sentence for the Jeronimo decision screen.
 *
 * Every dollar is an integer cent already published on `FundingAnalysis`.
 * This module does not price tax, rank a candidate, or read the fixture.
 */
import type { FundingAnalysis, FundingAnalysisNode } from "@/lib/contracts/fundingAnalysis";
import { formatDisplayCents, formatScenarioDate } from "@/components/jeronimo/motion/format";
import { resolveCandidate } from "@/components/jeronimo/motion/truth";
import { plainSentence, plainTicker } from "@/components/jeronimo/state/plainCopy";

/** The sentence shown beside the funding diagram. */
export interface FinalStrategy {
  /** Numbered steps, without the `1)` prefix. */
  steps: string[];
  /** Modeled cash cost of the recommended plan, in cents. Null when the engine withheld it. */
  totalCostCents: number | null;
  /** One paragraph, including the numbered steps and the modeled cost. */
  text: string;
}

/**
 * The engine's per-symbol sale sentence, with NVIDIA written out.
 *
 * @param notes - `portfolioImpact.notes` from the recommended candidate.
 * @returns The sentence after the `Sale math:` prefix, or null when the engine did not publish one.
 * Side effects: none.
 */
export function displaySaleMath(notes: readonly string[]): string | null {
  const note = notes.find((line) => line.startsWith("Sale math: "));
  if (!note) return null;
  const body = plainSentence(note.slice("Sale math: ".length));
  return body.length > 0 ? body : null;
}

/**
 * Plain-English plan: charge the card, sell the published lots, pay the statement.
 *
 * @param analysis - The published analysis. Amounts are integer cents. Dates are `YYYY-MM-DD`.
 * @returns The strategy, or null when no feasible candidate was recommended.
 *   Sale amounts are the sum of that holding's flows. A partial sale names the holding's published balance.
 *   The total is `costs.totalCents`. It is not recomputed from the steps.
 * Side effects: none.
 */
export function finalStrategy(analysis: FundingAnalysis): FinalStrategy | null {
  const candidate = resolveCandidate(analysis);
  if (!candidate || !candidate.feasible || analysis.status === "infeasible") return null;
  const nodes = new Map(analysis.nodes.map((node) => [node.id, node]));
  const steps: string[] = [];
  const purchase = formatDisplayCents(analysis.purchaseAmountCents);
  if (candidate.checkoutMethod === "card") {
    steps.push(`Put the ${purchase} dinner on the card.`);
  } else {
    steps.push(`Pay the ${purchase} dinner from checking.`);
  }
  const sale = saleStep(candidate.flows, nodes);
  if (sale) steps.push(sale);
  const statement = analysis.timeline.markers.find(
    (marker) => marker.kind === "statement" && marker.amountCents === analysis.purchaseAmountCents,
  );
  if (statement) {
    steps.push(`Pay the ${purchase} statement by ${formatScenarioDate(statement.date)}.`);
  }
  const totalCostCents = candidate.costs.totalCents;
  const numbered = steps.map((step, index) => `${index + 1}) ${step}`).join(" ");
  const total = totalCostCents === null ? "" : ` Total cost ${formatDisplayCents(totalCostCents)}.`;
  return {
    steps,
    totalCostCents,
    text: `Final strategy: ${numbered}${total}`,
  };
}

function saleStep(
  flows: FundingAnalysis["candidates"][number]["flows"],
  nodes: Map<string, FundingAnalysisNode>,
): string | null {
  const grouped: { id: string; soldCents: number; date: string }[] = [];
  for (const flow of flows) {
    const node = nodes.get(flow.fromNode);
    if (!node || node.kind !== "holding" || flow.amountCents <= 0) continue;
    const existing = grouped.find((row) => row.id === node.id);
    if (existing) {
      existing.soldCents += flow.amountCents;
      if (flow.date > existing.date) existing.date = flow.date;
    } else {
      grouped.push({ id: node.id, soldCents: flow.amountCents, date: flow.date });
    }
  }
  if (grouped.length === 0) return null;
  const latest = grouped.reduce((max, row) => (row.date > max ? row.date : max), grouped[0]!.date);
  const parts = grouped.map((row) => {
    const node = nodes.get(row.id);
    const name = plainTicker(node?.label ?? row.id);
    const sold = formatDisplayCents(row.soldCents);
    if (node && node.balanceCents > row.soldCents) {
      return `${sold} of the ${formatDisplayCents(node.balanceCents)} ${name}`;
    }
    return `${sold} of ${name}`;
  });
  return `Sell ${parts.join(" and ")} by ${formatScenarioDate(latest)}.`;
}
