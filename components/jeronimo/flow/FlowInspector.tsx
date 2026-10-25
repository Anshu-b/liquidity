/**
 * @module
 * Detail for the selected node or path.
 * Amounts, dates, and costs are the published fields only.
 */
import type {
  FundingAnalysisCandidate,
  FundingAnalysisNode,
} from "@/lib/contracts/fundingAnalysis";
import type { FlowSelection, PlacedFlow } from "@/components/jeronimo/flow/layout";
import {
  formatCents,
  formatDisplayCents,
  formatScenarioDate,
  phaseLabel,
  publishedCostLines,
} from "@/components/jeronimo/motion/format";
import { holdingWithKind, plainSentence } from "@/components/jeronimo/state/plainCopy";
import { AnimatedNumber } from "@/components/jeronimo/motion/AnimatedNumber";

/**
 * Inspector panel.
 *
 * @param props - The current selection and the published records it points at.
 * @returns A polite live region. An empty selection explains how to choose a node or path.
 * Side effects: none.
 */
export function FlowInspector({
  selection,
  node,
  unused = false,
  placed,
  candidate,
}: {
  selection: FlowSelection | null;
  node: FundingAnalysisNode | null;
  /** True when this holding is drawn but the plan does not sell it. */
  unused?: boolean;
  placed: PlacedFlow | null;
  candidate: FundingAnalysisCandidate | null;
}) {
  return (
    <div
      data-testid="flow-inspector"
      aria-live="polite"
      className="border-t border-line px-4 py-1 sm:px-5"
    >
      {selection === null ? (
        <p className="text-sm text-muted">
          Select a source, a destination, or a path for the amount, date, and cost.
        </p>
      ) : null}
      {selection?.type === "node" && node ? <NodeDetail node={node} unused={unused} /> : null}
      {selection?.type === "flow" && placed ? (
        <FlowDetail placed={placed} candidate={candidate} />
      ) : null}
      {selection && !node && !placed ? (
        <p className="text-sm text-muted">That selection is not in this result.</p>
      ) : null}
    </div>
  );
}

function NodeDetail({ node, unused }: { node: FundingAnalysisNode; unused: boolean }) {
  return (
    <div>
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        {node.locked ? "Protected" : unused ? "Not used" : "Account"}
      </p>
      <h3 className="mt-1 text-base font-semibold tracking-tight text-ink">
        {node.kind === "holding" ? holdingWithKind(node.label) : node.label}
      </h3>
      {node.locked ? (
        <p className="mt-1 text-sm text-ink">Protected. Excluded from funding.</p>
      ) : null}
      {unused ? <p className="mt-1 text-sm text-ink">Not used in this plan.</p> : null}
      <p className="mt-3 font-mono text-lg tabular-nums text-ink">
        {node.locked ? "Excluded" : formatDisplayCents(node.balanceCents)}
      </p>
    </div>
  );
}

function FlowDetail({
  placed,
  candidate,
}: {
  placed: PlacedFlow;
  candidate: FundingAnalysisCandidate | null;
}) {
  const flow = placed.flow;
  const later = flow.phase === "later";
  const lines = candidate ? publishedCostLines(candidate.costs) : [];
  const planCost = candidate?.costs.totalCents;
  return (
    <div>
      <p
        className={`font-mono text-[11px] uppercase tracking-[0.14em] ${later ? "text-copper" : "text-forest"}`}
      >
        {phaseLabel(flow.phase, flow.date)}
      </p>
      <h3 className="mt-1 text-base font-semibold tracking-tight text-ink">
        {later ? "This movement does not happen at checkout." : "This movement is at checkout."}
      </h3>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted">Amount</dt>
          <dd className="mt-0.5">
            <AnimatedNumber amountCents={flow.amountCents} className="text-base" />
          </dd>
        </div>
        <div>
          <dt className="text-muted">Date</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-ink">
            {formatScenarioDate(flow.date)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Leg cost</dt>
          <dd className="mt-0.5">
            <AnimatedNumber amountCents={flow.costCents} className="text-base" />
          </dd>
        </div>
        <div>
          <dt className="text-muted">Plan cost</dt>
          <dd className="mt-0.5 text-ink">
            {planCost == null
              ? candidate?.costs.totalUnavailableReason
                ? plainSentence(candidate.costs.totalUnavailableReason)
                : "Not computed"
              : formatCents(planCost)}
          </dd>
        </div>
      </dl>
      {lines.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm text-ink">
          {lines.map((line) => (
            <li key={`${line.label}:${line.amountCents}`} className="flex justify-between gap-3">
              <span>{line.label}</span>
              <span className="font-mono tabular-nums">{formatCents(line.amountCents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <FactList title="Constraints" items={flow.constraintIds.map((item) => plainSentence(item))} />
      <FactList
        title="Notes"
        items={candidate?.portfolioImpact.notes.map((item) => plainSentence(item))}
      />
    </div>
  );
}

function FactList({ title, items }: { title: string; items: readonly string[] | undefined }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-ink">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
