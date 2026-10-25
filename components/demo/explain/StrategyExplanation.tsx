/**
 * @module
 * Ranked and rejected strategies for Autopilot and Capital Studio.
 *
 * Amounts are the server cents. A rephrase button may ask Claude to restate
 * the facts. It does not replace those cents.
 */
"use client";

import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { StaggerItem, StaggerList } from "@/components/motion";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import { costLabel, REASON_LABELS } from "@/components/demo/explain/labels";
import { TaxSummary, type TaxSummaryModel } from "@/components/demo/portfolio/TaxSummary";
import { askAssistant } from "@/lib/api/client";
import type { StrategyCandidateEvaluation, StrategyComparison } from "@/lib/contracts";

/**
 * Strategy explanation.
 *
 * @param props.comparison - Server evaluation. Eligible length is 0–5.
 * @param props.context - Snapshot counter and plan id for an optional rephrase. Omitted hides the button.
 * @param props.saleTax - Illustrative summaries keyed by candidate id. A summary renders only when its tax equals that candidate's tax cost line.
 * @returns The ranked cards, the rejected list, and the fixed infeasible headline when nothing qualifies.
 * Side effects: the rephrase button calls `POST /api/assistant`. Rendering does not.
 */
export function StrategyExplanation({
  comparison,
  context,
  saleTax,
}: {
  comparison: StrategyComparison;
  context?: { snapshotVersion: number; planId: string };
  saleTax?: Readonly<Record<string, TaxSummaryModel>>;
}) {
  const recommended = comparison.eligible[0];
  const facts = [...(recommended?.facts ?? []), ...comparison.rejected.flatMap((row) => row.facts)];
  return (
    <section
      className="space-y-4"
      aria-labelledby="why-strategy-heading"
      data-testid="strategy-explanation"
    >
      <div>
        <p className={eyebrowClass}>Why this plan</p>
        <h3 id="why-strategy-heading" className="mt-1 text-base font-semibold text-ink">
          {comparison.headline}
        </h3>
        <p className="mt-2 max-w-3xl text-sm text-muted">{comparison.preferenceNote}</p>
        {comparison.omittedFeasibleCount > 0 ? (
          <p className="mt-2 text-sm text-muted">
            {comparison.omittedFeasibleCount} more feasible{" "}
            {comparison.omittedFeasibleCount === 1 ? "candidate is" : "candidates are"} not shown.
            The cap is five.
          </p>
        ) : null}
      </div>
      {comparison.infeasible ? (
        <p
          className={`${panelClass} p-4 text-sm text-ink`}
          role="status"
          data-testid="no-feasible-strategy"
        >
          No feasible strategy under these constraints
        </p>
      ) : (
        <StaggerList className="grid gap-3 lg:grid-cols-2">
          {comparison.eligible.map((candidate) => (
            <StaggerItem key={candidate.candidateId}>
              <CandidateCard
                candidate={candidate}
                recommended={candidate.rank === 1}
                tax={saleTax?.[candidate.candidateId]}
              />
            </StaggerItem>
          ))}
        </StaggerList>
      )}
      {comparison.rejected.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-ink">Not available</h4>
          <ul className="mt-2 space-y-2">
            {comparison.rejected.map((candidate) => (
              <li key={candidate.candidateId} className={`${panelClass} p-3`}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-ink">Why not {candidate.label}</p>
                  {candidate.reasonCodes.map((code) => (
                    <Badge key={code} tone={code === "insufficient_data" ? "risk" : "danger"}>
                      {REASON_LABELS[code]}
                    </Badge>
                  ))}
                </div>
                <ul className="mt-2 space-y-1 text-sm text-muted">
                  {candidate.facts.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {context && facts.length > 0 ? <Rephrase facts={facts} context={context} /> : null}
      <p className="text-xs text-muted">
        Illustrative tax and yield are estimates. They are not a guaranteed investment or tax
        outcome. No money moves from this comparison.
      </p>
    </section>
  );
}

function CandidateCard({
  candidate,
  recommended,
  tax,
}: {
  candidate: StrategyCandidateEvaluation;
  recommended: boolean;
  tax?: TaxSummaryModel;
}) {
  const lines = Object.entries(candidate.costBreakdown);
  const taxLine = taxLineCents(candidate.costBreakdown);
  const showTax =
    tax !== undefined && tax.estimatedTaxCents !== null && tax.estimatedTaxCents === taxLine;
  return (
    <article
      className={`${panelClass} h-full border p-4 ${recommended ? "border-forest" : "border-line"}`}
    >
      <p className={eyebrowClass}>{recommended ? "Why recommended" : `Rank ${candidate.rank}`}</p>
      <h4 className="mt-1 text-sm font-semibold text-ink">{candidate.label}</h4>
      <div className="mt-3">
        <MoneyFigure
          amountCents={candidate.estimatedCostCents}
          size="md"
          label={`${candidate.label} modeled cost`}
        />
        <p className="mt-1 text-xs text-muted">
          Modeled incremental cash cost from the server total.
        </p>
      </div>
      {lines.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {lines.map(([key, amountCents]) => (
            <li key={key} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">{costLabel(key)}</span>
              <MoneyFigure amountCents={amountCents} size="sm" label={costLabel(key)} />
            </li>
          ))}
        </ul>
      ) : null}
      {showTax && tax ? (
        <div className="mt-3 border-t border-line pt-3" data-testid="explanation-tax">
          <TaxSummary summary={tax} heading="Illustrative tax in this cost" />
        </div>
      ) : null}
      {candidate.composition.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm text-ink">
          {candidate.composition.map((leg) => (
            <li key={`${leg.kind}-${leg.sourceId}-${leg.expectedSettlementOn}`}>
              {leg.kind.replaceAll("_", " ")} · settles {leg.expectedSettlementOn}
              <span className="mt-1 block">
                <MoneyFigure amountCents={leg.amountCents} size="sm" label={`${leg.kind} amount`} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="mt-3 flex flex-wrap gap-2">
        {candidate.reasonCodes.map((code) => (
          <li key={code}>
            <Badge
              tone={code === "portfolio_risk" || code === "unfavorable_cost" ? "risk" : "neutral"}
            >
              {REASON_LABELS[code]}
            </Badge>
          </li>
        ))}
        <li>
          <Badge tone="neutral">
            {candidate.settlementConfidence === "late"
              ? "Settlement late"
              : candidate.settlementConfidence === "unknown"
                ? "Settlement unknown"
                : "Settlement modeled"}
          </Badge>
        </li>
        {candidate.dependsOnExpectedIncome ? (
          <li>
            <Badge tone="risk">Depends on expected income</Badge>
          </li>
        ) : null}
        {candidate.policyRestricted ? (
          <li>
            <Badge tone="danger">Policy restriction</Badge>
          </li>
        ) : null}
      </ul>
      <ul className="mt-3 space-y-1 text-sm text-muted">
        {candidate.facts
          .filter((fact) => !fact.includes("=") || fact.startsWith("Why"))
          .map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
      </ul>
    </article>
  );
}

/**
 * @param breakdown - Server cost lines, in cents.
 * @returns The illustrative tax line, or null when this candidate has no tax component.
 * Side effects: none.
 */
function taxLineCents(breakdown: Readonly<Record<string, number>>): number | null {
  if (breakdown.capital_gains_tax !== undefined) return breakdown.capital_gains_tax;
  if (breakdown.illustrative_tax !== undefined) return breakdown.illustrative_tax;
  return null;
}

function Rephrase({
  facts,
  context,
}: {
  facts: string[];
  context: { snapshotVersion: number; planId: string };
}) {
  const [answer, setAnswer] = useState<string | null>(null);
  const [provenance, setProvenance] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className={`${panelClass} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className={eyebrowClass}>Optional rephrase</p>
          <p className="mt-1 text-sm text-muted">
            Claude may restate the facts. The amounts above stay the server totals.
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            void askAssistant({
              message: [
                "Rephrase these engine facts in plain language.",
                "Do not add a dollar amount, a tax, a ranking, or a reason that is not already written here.",
                ...facts,
              ].join("\n"),
              planId: context.planId,
              expectedSnapshotVersion: context.snapshotVersion,
            })
              .then((result) => {
                setAnswer(result.answer);
                setProvenance(result.provenance ?? "fixture");
              })
              .catch((caught: unknown) => {
                setAnswer(null);
                setError(
                  caught instanceof Error ? caught.message : "The rephrase did not complete.",
                );
              })
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Rephrasing" : "Rephrase the facts"}
        </Button>
      </div>
      {error ? (
        <p className="mt-3 text-sm text-copper" role="alert">
          {error}
        </p>
      ) : null}
      {answer ? (
        <div className="mt-3" data-testid="strategy-rephrase">
          <p className={eyebrowClass}>
            {provenance === "live" ? "Live rephrase" : "Fixture rephrase"}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink">{answer}</p>
        </div>
      ) : null}
    </div>
  );
}
