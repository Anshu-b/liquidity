/**
 * @module
 * Recommendation stage. Figures come from the parsed analysis.
 * An infeasible plan keeps the infeasible sentence and does not count up as a success.
 */
"use client";

import type { ReactNode } from "react";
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
  controls,
  statusTestId,
  onSelect,
}: {
  view: RecommendationView | null;
  analysis: FundingAnalysis | null;
  previous: FundingAnalysis | null;
  change: PlanChange | null;
  /** Stress-test controls. Shown with the plan and the diagram, not on their own screen. */
  controls?: ReactNode;
  statusTestId?: string;
  onSelect: (selection: EngineSelection) => void;
}) {
  if (!view) {
    return (
      <div
        className="flex h-full min-h-0 flex-col gap-3 overflow-hidden"
        data-testid="reveal-stage"
      >
        {controls}
        {statusTestId ? (
          <p className="sr-only" data-testid={statusTestId}>
            The engine has not returned a plan.
          </p>
        ) : null}
        <p className="max-w-md text-sm text-muted">
          The engine has not returned a plan. Ask it to find a way to pay before reading a
          recommendation.
        </p>
      </div>
    );
  }

  const animate = shouldAnimateAsFeasible(view);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden" data-testid="reveal-stage">
      {controls}
      {statusTestId ? (
        <p className="sr-only" data-testid={statusTestId}>
          {statusLabel(view)}
        </p>
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(0,0.68fr)_minmax(0,1.32fr)]">
        <div className="min-h-0 overflow-hidden">
          {previous && analysis ? (
            <div
              className={
                change && change.lines.length > 0
                  ? "mb-1 rounded-2xl border border-copper bg-surface px-3 py-1"
                  : "mb-1"
              }
              data-testid={change && change.lines.length > 0 ? "plan-change" : undefined}
              data-emphasis={change?.emphasis}
            >
              <TwistTransition previous={previous} next={analysis} />
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <Badge tone={view.infeasible ? "danger" : view.approvalRequired ? "risk" : "positive"}>
              {statusWord(view)}
            </Badge>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              Recommendation
            </p>
          </div>
          <h2
            className="mt-1 font-serif text-2xl leading-snug tracking-tight text-ink"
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
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Fact
                term="Checkout"
                value={view.checkoutMethod ?? "Not stated"}
                detail={view.checkoutDetail}
              />
              <Fact term="Eventual source" value={view.fundingSource ?? "Not stated"} />
              <Fact
                term={view.fundingWhenLabel}
                value={view.fundingWhen ?? "Not stated"}
                testId="funding-when"
              />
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
          {view.why ? <p className="mt-2 max-w-xl text-sm text-ink">{view.why}</p> : null}
          <div className="mt-2">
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

function Fact({
  term,
  value,
  detail,
  testId,
}: {
  term: string;
  value: string;
  detail?: string | null;
  testId?: string;
}) {
  return (
    <div data-testid={testId}>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value}</dd>
      {detail ? <dd className="text-xs text-muted">{detail}</dd> : null}
    </div>
  );
}

function CostBreakdown({ view }: { view: RecommendationView }) {
  const candidate = view.raw.candidates.find((item) => item.id === view.raw.recommendedCandidateId);
  if (!candidate) return null;
  const lines = publishedCostLines(candidate.costs).filter((line) => line.amountCents > 0);
  const added = lines.reduce((sum, line) => sum + line.amountCents, 0);
  const purchase = view.raw.purchaseAmountCents;
  const transaction = purchase + added;
  return (
    <div className="mt-1" data-testid="cost-breakdown">
      <p className="text-xs text-ink">Purchase {formatCents(purchase)}</p>
      {lines.map((line) => (
        <p key={line.label} className="text-xs text-copper">
          + added cost · {line.label} {formatCents(line.amountCents)}
        </p>
      ))}
      <p className="text-sm font-semibold text-ink" data-testid="transaction-total">
        Total cost of this transaction {formatCents(transaction)}
      </p>
    </div>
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
