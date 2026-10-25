/**
 * @module
 * Recommendation stage. Figures come from the parsed analysis.
 * An infeasible plan keeps the infeasible sentence and does not count up as a success.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { CountUpMoney } from "@/components/motion";
import { Badge } from "@/components/ui";
import { formatCents, publishedCostLines } from "@/components/jeronimo/motion/format";
import { candidateCostLabel } from "@/components/jeronimo/state/plainCopy";
import { AnalysisSequence } from "@/components/jeronimo/analysis/AnalysisSequence";
import { CapitalFlowSlot, type EngineSelection } from "@/components/jeronimo/shell/slots";
import { TwistTransition } from "@/components/jeronimo/twist/TwistTransition";
import {
  plainDollars,
  shouldAnimateAsFeasible,
  statusLabel,
  type PlanChange,
  type RecommendationView,
} from "@/components/jeronimo/state/model";

/**
 * Reveal and reoptimize share this layout.
 *
 * @param props - The parsed view, the analysis for the flow slot, and an optional diff.
 * @returns Checkout, source, timing, cost, and the distinct candidates. Empty when no analysis exists.
 * Side effects: a count-up only when the plan is feasible and the cost is a number.
 */
export function RevealStage({
  view,
  analysis,
  previous,
  change,
  onSelect,
}: {
  view: RecommendationView | null;
  analysis: FundingAnalysis | null;
  previous: FundingAnalysis | null;
  change: PlanChange | null;
  onSelect: (selection: EngineSelection) => void;
}) {
  if (!view) {
    return (
      <div className="flex h-full items-center" data-testid="reveal-stage">
        <p className="max-w-md text-sm text-muted">
          The engine has not returned a plan. Ask it to find a way to pay before reading a
          recommendation.
        </p>
      </div>
    );
  }

  const animate = shouldAnimateAsFeasible(view);
  return (
    <div
      className="grid h-full min-h-0 gap-4 overflow-hidden lg:grid-cols-[minmax(0,0.68fr)_minmax(0,1.32fr)]"
      data-testid="reveal-stage"
    >
      <div className="min-h-0 overflow-hidden">
        {previous && analysis ? <TwistTransition previous={previous} next={analysis} /> : null}
        {change ? <ChangeNote change={change} /> : null}
        <div className="flex items-center gap-2">
          <Badge tone={view.infeasible ? "danger" : view.approvalRequired ? "risk" : "positive"}>
            {statusWord(view)}
          </Badge>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            Recommendation
          </p>
        </div>
        <h2
          className="mt-2 font-serif text-2xl leading-snug tracking-tight text-ink"
          data-testid="decision-headline"
        >
          {statusLabel(view)}
        </h2>
        {view.infeasible ? (
          <div className="mt-3 space-y-2 text-sm text-ink" data-testid="infeasible-copy">
            <p>{view.reason ?? "The engine did not add a separate reason."}</p>
            <p className="text-muted">
              Next, change the purchase, the reserve, or the paycheck date, then ask again.
            </p>
          </div>
        ) : (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Fact
              term="Checkout"
              value={view.checkoutMethod ?? "Not stated"}
              detail={view.checkoutDetail}
            />
            <Fact term="Eventual source" value={view.fundingSource ?? "Not stated"} />
            <Fact term={view.fundingWhenLabel} value={view.fundingWhen ?? "Not stated"} />
            <div>
              <dt className="text-xs text-muted">Modeled cost</dt>
              <dd className="mt-0.5" data-testid="modeled-cost">
                {animate ? (
                  <CountUpMoney amountCents={view.costCents} size="sm" label="Modeled cost" />
                ) : (
                  <span className="text-sm text-muted">
                    {view.costCents === null ? "Not computed" : plainDollars(view.costCents)}
                  </span>
                )}
              </dd>
              <CostBreakdown view={view} />
            </div>
            <Fact term="Reserve" value={view.risk ?? "No reserve breach was reported."} />
            <Fact term="Approval" value={approvalCopy(view.approvalRequired)} />
          </dl>
        )}
        {view.why ? <p className="mt-3 max-w-xl text-sm text-ink">{view.why}</p> : null}
        <div className="mt-3">
          {analysis ? (
            <AnalysisSequence
              analysis={analysis}
              collapseRejected
              onSelect={(id) => onSelect({ id, kind: "candidate" })}
            />
          ) : (
            <CandidateList view={view} />
          )}
        </div>
      </div>
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <CapitalFlowSlot analysis={analysis} onSelect={onSelect} />
      </div>
    </div>
  );
}

function ChangeNote({ change }: { change: PlanChange }) {
  if (change.lines.length === 0) return null;
  return (
    <div
      data-testid="plan-change"
      data-emphasis={change.emphasis}
      className={`mb-3 rounded-2xl border px-3 py-2 ${change.emphasis === "strong" ? "border-copper bg-surface" : "border-line bg-surface"}`}
    >
      <p className="text-sm font-medium text-ink">
        {change.emphasis === "strong"
          ? "The recommendation changed."
          : "The figures updated. The recommendation is the same."}
      </p>
      {change.lines.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {change.lines.map((line) => (
            <li key={line.label} className="text-xs text-muted">
              {line.label}: {line.previous} → {line.next}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CandidateList({ view }: { view: RecommendationView }) {
  if (view.candidates.length === 0) {
    return <p className="text-sm text-muted">The engine returned no candidates.</p>;
  }
  return (
    <ul className="space-y-2" data-testid="candidate-list">
      {view.candidates.map((candidate) => (
        <li key={candidate.id} className="rounded-2xl border border-line bg-surface px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">{candidate.label}</p>
            <Badge
              tone={candidate.recommended ? "positive" : candidate.feasible ? "neutral" : "danger"}
            >
              {candidate.recommended
                ? "Recommendation"
                : candidate.feasible
                  ? "Feasible"
                  : "Not feasible"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted">
            {candidateCostLabel(candidate.costCents, candidate.feasible)}
            {candidate.summary ? ` · ${candidate.summary}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Fact({ term, value, detail }: { term: string; value: string; detail?: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value}</dd>
      {detail ? <dd className="text-xs text-muted">{detail}</dd> : null}
    </div>
  );
}

function CostBreakdown({ view }: { view: RecommendationView }) {
  const candidate = view.raw.candidates.find((item) => item.id === view.raw.recommendedCandidateId);
  if (!candidate) return null;
  const lines = publishedCostLines(candidate.costs);
  if (lines.length === 0) return null;
  const tax = candidate.costs.combinedTaxCents;
  const yieldCents = candidate.costs.forgoneYieldCents;
  const total = candidate.costs.totalCents;
  const yieldExplains =
    tax !== null && yieldCents > 0 && total !== null && total === tax + yieldCents;
  return (
    <details className="mt-1" data-testid="cost-breakdown">
      <summary className="cursor-pointer text-xs text-muted">What is included</summary>
      <ul className="mt-1 space-y-1">
        {lines.map((line) => (
          <li key={line.label} className="text-xs text-ink">
            {line.label}: {formatCents(line.amountCents)}
          </li>
        ))}
      </ul>
      {yieldExplains ? (
        <p className="mt-1 text-xs text-muted">
          The modeled cost is the capital-gains tax plus forgone savings yield. The yield is{" "}
          {formatCents(yieldCents)}, which is why the total is higher than the tax alone.
        </p>
      ) : null}
    </details>
  );
}

function statusWord(view: RecommendationView): string {
  if (view.infeasible) return "Not feasible";
  if (view.planStatus === "needs_approval") return "Needs approval";
  return "Feasible";
}

function approvalCopy(required: boolean | null): string {
  if (required === true) return "Approval needed before anything moves.";
  if (required === false) return "No approval is required for this proposal. Nothing has moved.";
  return "Not stated";
}
