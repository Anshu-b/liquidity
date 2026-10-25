/**
 * @module
 * Joins the studio's asset list to the plan on screen.
 *
 * Amounts stay integer cents from the adapter. This file does not price a plan.
 */
import type { StudioDiagramNode, StudioStrategy } from "@/lib/demo/capitalStudio/types";

/** One row of the funding diagram. */
export interface DiagramRow {
  /** Account, lot, or property id. */
  id: string;
  label: string;
  kind: StudioDiagramNode["kind"];
  /** Asset size in integer cents. */
  balanceCents: number;
  /**
   * Cents this plan sends to the goal. Null when the plan does not draw the asset.
   * A funded plan's flows add up to the goal.
   */
  flowCents: number | null;
  /** Plain reason when `flowCents` is null. Null when the row flows. */
  reason: string | null;
  /** Rate or tax sentence for a flowing slice. Null when there is nothing extra. */
  context: string | null;
  /** Funding action id for the detail dialog. Null when the row does not flow. */
  actionId: string | null;
}

/**
 * Lays the selected plan over the full asset list.
 *
 * @param nodes - Every asset, in diagram order. Balances are integer cents.
 * @param strategy - The plan on screen. Null leaves every row idle.
 * @returns One row per asset. A flowing row's `flowCents` is the action amount.
 *   An idle row keeps `idleReason`. An action whose source is not in `nodes` is
 *   omitted. It does not throw.
 * Side effects: none.
 */
export function composeDiagram(
  nodes: readonly StudioDiagramNode[],
  strategy: StudioStrategy | null,
): DiagramRow[] {
  const flows = new Map<string, { cents: number; actionId: string; context: string | null }>();
  for (const source of strategy?.sources ?? []) {
    if (source.amountCents <= 0) continue;
    const current = flows.get(source.sourceId);
    if (current) {
      current.cents += source.amountCents;
      continue;
    }
    flows.set(source.sourceId, {
      cents: source.amountCents,
      actionId: source.id,
      context: source.context,
    });
  }
  return nodes.map((node) => {
    const flow = flows.get(node.id);
    if (!flow) {
      return {
        id: node.id,
        label: node.label,
        kind: node.kind,
        balanceCents: node.balanceCents,
        flowCents: null,
        reason: node.idleReason,
        context: null,
        actionId: null,
      };
    }
    return {
      id: node.id,
      label: node.label,
      kind: node.kind,
      balanceCents: node.balanceCents,
      flowCents: flow.cents,
      reason: null,
      context: flow.context,
      actionId: flow.actionId,
    };
  });
}
