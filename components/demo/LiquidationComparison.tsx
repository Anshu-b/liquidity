/**
 * @module
 * Modeled sale comparison inside Capital Studio.
 *
 * The panel calls `POST /api/liquidation` and renders that response. It does
 * not import the finance engine, and it has no control that submits an order.
 */
"use client";

import { useEffect, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { HoldingRiskBadge } from "@/components/demo/HoldingRiskBadge";
import { Shake, StaggerCard, StaggerGroup } from "@/components/motion";
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { TaxSummary, type TaxSummaryModel } from "@/components/demo/portfolio/TaxSummary";
import {
  humanizeEngineText,
  policyErrorCopy,
  provenancePanelLabel,
} from "@/components/demo/policyCopy";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import { StrategyExplanation } from "@/components/demo/explain";
import { fetchWorkspace } from "@/lib/api/client";
import {
  strategyComparisonSchema,
  type DemoPersonaId,
  type StrategyComparison,
} from "@/lib/contracts";

const OBJECTIVES = [
  { id: "lowest_modeled_cost", label: "Lowest modeled cost" },
  { id: "preserve_diversification", label: "Preserve diversification" },
  { id: "balanced", label: "Balanced" },
] as const;

type ObjectiveId = (typeof OBJECTIVES)[number]["id"];

interface SaleLegView {
  holdingId: string;
  symbol: string;
  lotId: string;
  unitsToSell: string;
  estimatedGrossCents: number;
  estimatedRealizedGainCents: number | null;
  estimatedImmediateTaxCashCents: number | null;
  estimatedFeesAndSlippageCents: number;
  estimatedNetProceedsCents: number | null;
  settleOn: string;
  priceProvenance: "fixture" | "live";
}

interface CandidateView {
  id: string;
  feasible: boolean;
  legs: SaleLegView[];
  estimatedNetProceedsCents: number | null;
  fundingShortfallCents: number;
  extraCashCents: number;
  concentrationBefore: number | null;
  concentrationAfter: number | null;
  annualizedVolatilityBefore: number | null;
  annualizedVolatilityAfter: number | null;
  hardConstraintViolations: string[];
  softPolicyWarnings: string[];
  scoreExplanation: string[];
  simulated: true;
  /** Present when the route attached an illustrative summary. Absent on an older payload. */
  taxSummary?: unknown;
}

interface HoldingView {
  holdingId: string;
  symbol: string;
  markCents: number | null;
  priceStatus: "scenario" | "stale" | "unavailable";
  annualizedVolatility: number | null;
  excludedReason: string | null;
}

interface AnalysisView {
  priceProvenance: "fixture" | "live";
  marketDataStatus: string;
  obligationDueOn: string;
  fundingDeadline: string;
  candidates: CandidateView[];
  excluded: { instrumentKey: string; holdingId: string; reasonCode: string }[];
  warnings: string[];
  holdings: HoldingView[];
  assumptions: { lossOffsetAssumed: boolean; fixedFeeCents: number };
  comparison?: StrategyComparison;
}

/**
 * Three-objective sale comparison for the open demo session.
 *
 * @param props - Persona, snapshot counter, and the net cash need in cents.
 * @returns The comparison, or a status line when the session cannot model a sale.
 * Side effects: `GET /api/workspace` and three `POST /api/liquidation` calls.
 */
export function LiquidationComparison({
  personaId,
  snapshotVersion,
  netCashNeedCents,
}: {
  personaId: DemoPersonaId;
  snapshotVersion: number;
  netCashNeedCents: number;
}) {
  const [objective, setObjective] = useState<ObjectiveId>("lowest_modeled_cost");
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "idle">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [analyses, setAnalyses] = useState<Partial<Record<ObjectiveId, AnalysisView>>>({});

  useEffect(() => {
    if (personaId !== "jordan" || netCashNeedCents <= 0) return;
    const controller = new AbortController();
    void (async () => {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      setStatus("loading");
      setMessage(null);
      try {
        const next = await loadAnalyses(netCashNeedCents, excludedIds, controller.signal);
        if (controller.signal.aborted) return;
        setAnalyses(next);
        setStatus("ready");
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setStatus("error");
        setMessage(
          error instanceof Error
            ? humanizeEngineText(error.message)
            : "The modeled sale could not be loaded.",
        );
      }
    })();
    return () => controller.abort();
  }, [personaId, snapshotVersion, netCashNeedCents, excludedIds, attempt]);

  if (personaId !== "jordan") {
    return (
      <section
        className={`${panelClass} p-4 sm:p-5`}
        aria-labelledby="liquidation-heading"
        data-testid="liquidation-comparison"
      >
        <h3 id="liquidation-heading" className="text-base font-semibold text-ink">
          Modeled sale comparison
        </h3>
        <p className="mt-2 text-sm text-muted">
          Sale modeling is shown for Ishayu. Alex&apos;s plan does not sell investments, and nothing
          on this screen is an order.
        </p>
      </section>
    );
  }

  if (netCashNeedCents <= 0) {
    return (
      <section
        className={`${panelClass} p-4 sm:p-5`}
        aria-labelledby="liquidation-heading"
        data-testid="liquidation-comparison"
      >
        <h3 id="liquidation-heading" className="text-base font-semibold text-ink">
          Modeled sale comparison
        </h3>
        <p className="mt-2 text-sm text-muted" role="status">
          There is no cash need to model. Nothing was traded.
        </p>
      </section>
    );
  }

  const current = analyses[objective];
  const tops = OBJECTIVES.map(
    (item) =>
      analyses[item.id]?.candidates.find((candidate) => candidate.feasible)?.id ??
      analyses[item.id]?.candidates[0]?.id,
  ).filter((id): id is string => Boolean(id));
  const collapsed = new Set(tops).size === 1 && tops.length === OBJECTIVES.length;
  const shown = (current?.candidates ?? []).slice(0, 3);

  const provenance = current?.priceProvenance ?? "fixture";
  const panelLabel = provenancePanelLabel(provenance);
  const loading = status === "loading";

  return (
    <section
      className={`${panelClass} p-4 sm:p-5`}
      aria-labelledby="liquidation-heading"
      aria-busy={loading}
      data-testid="liquidation-comparison"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={eyebrowClass}>Simulated analysis</p>
          <h3 id="liquidation-heading" className="mt-1 text-base font-semibold text-ink">
            Modeled sale comparison
          </h3>
        </div>
        <span data-testid="provenance-badge">
          <Badge tone={provenance === "live" ? "risk" : "neutral"}>{panelLabel}</Badge>
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">
        These alternatives use {panelLabel.toLowerCase()}. No investment is sold. Loss offset is
        off. Illustrative tax is not tax advice.
      </p>
      {current?.comparison ? (
        <div className="mt-4">
          <StrategyExplanation
            comparison={current.comparison}
            saleTax={saleTaxForExplanation(current)}
          />
        </div>
      ) : null}
      {loading ? (
        <p className="mt-3 text-sm text-muted" role="status">
          Modeling sale alternatives. Earlier results stay on screen until the new ones arrive.
        </p>
      ) : null}
      {status === "error" ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-copper">{message}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {current ? (
        <>
          <p className="mt-3 text-sm text-muted">
            Obligation date {current.obligationDueOn}. Cash must be available by{" "}
            {current.fundingDeadline} after the payment buffer. Evidence:{" "}
            {evidenceLabel(current.marketDataStatus)}. Fees in this view are{" "}
            {current.assumptions.fixedFeeCents} cents.
          </p>
          {current.holdings.length === 0 ? (
            <p className="mt-4 text-sm text-muted" role="status">
              No holdings are available to model.
            </p>
          ) : (
            <fieldset className="mt-4" disabled={loading}>
              <legend className={eyebrowClass}>Leave out of this analysis</legend>
              <p className="mt-1 text-sm text-muted">
                A checked holding is passed as a never-sell filter for this request only. It is not
                a saved policy.
              </p>
              <ul className="mt-2 space-y-2">
                {current.holdings.map((holding) => (
                  <li key={holding.holdingId} className="text-sm">
                    <Shake
                      active={Boolean(holding.excludedReason)}
                      className="flex flex-wrap items-center gap-2 rounded-xl"
                    >
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={excludedIds.includes(holding.holdingId)}
                          onChange={() =>
                            setExcludedIds((currentIds) =>
                              currentIds.includes(holding.holdingId)
                                ? currentIds.filter((id) => id !== holding.holdingId)
                                : [...currentIds, holding.holdingId],
                            )
                          }
                        />
                        <span className="font-medium text-ink">{holding.symbol}</span>
                      </label>
                      <HoldingRiskBadge
                        provenance={provenance}
                        priceStatus={holding.priceStatus}
                        volatility={holding.annualizedVolatility}
                      />
                      {holding.excludedReason ? (
                        <Badge tone="risk">{humanizeEngineText(holding.excludedReason)}</Badge>
                      ) : null}
                    </Shake>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Sale objective">
            {OBJECTIVES.map((item) => (
              <Button
                key={item.id}
                variant={objective === item.id ? "primary" : "secondary"}
                aria-pressed={objective === item.id}
                onClick={() => setObjective(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>
          {collapsed ? (
            <p className="mt-3 text-sm text-muted">
              These objectives land on the same modeled sale. The supplied inputs do not support a
              different alternative.
            </p>
          ) : null}
          {shown.length === 0 ? (
            <p className="mt-4 text-sm text-muted" role="status">
              No modeled bundle funds this need. The gap stays unfunded. Protected holdings are not
              recommended, and nothing was traded.
            </p>
          ) : (
            <StaggerGroup className="mt-4 grid gap-3 lg:grid-cols-3">
              {shown.map((candidate, index) => (
                <StaggerCard key={candidate.id}>
                  <Shake
                    active={!candidate.feasible || candidate.hardConstraintViolations.length > 0}
                    className="h-full rounded-xl"
                  >
                    <article className="h-full rounded-xl border border-line p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className={eyebrowClass}>
                          {index === 0 ? "First under this objective" : "Alternative"}
                        </p>
                        <Badge tone={candidate.feasible ? "positive" : "risk"}>
                          {candidate.feasible ? "Meets the net need" : "Does not fund"}
                        </Badge>
                      </div>
                      <div className="mt-2">
                        <MoneyFigure
                          amountCents={candidate.estimatedNetProceedsCents}
                          size="sm"
                          label="Modeled net proceeds"
                        />
                      </div>
                      <p className="mt-2 text-sm text-muted">
                        {candidate.legs
                          .map((leg) => `${leg.unitsToSell} ${leg.symbol} (${leg.lotId})`)
                          .join("; ") || "No lot in this bundle."}
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        HHI {formatRatio(candidate.concentrationBefore)} →{" "}
                        {formatRatio(candidate.concentrationAfter)}
                      </p>
                      {candidate.fundingShortfallCents > 0 ? (
                        <p className="mt-2 text-sm text-copper">
                          Shortfall {candidate.fundingShortfallCents} cents. This bundle does not
                          fund the need.
                        </p>
                      ) : null}
                      {candidate.hardConstraintViolations.map((code) => (
                        <p key={code} className="mt-2 text-sm text-copper">
                          {humanizeEngineText(code)}
                        </p>
                      ))}
                      {candidate.softPolicyWarnings.map((code) => (
                        <p key={code} className="mt-2 text-sm text-muted">
                          {humanizeEngineText(code)}
                        </p>
                      ))}
                      <CandidateTax value={candidate.taxSummary} />
                    </article>
                  </Shake>
                </StaggerCard>
              ))}
            </StaggerGroup>
          )}
          {shown[0] ? <Breakdown candidate={shown[0]} /> : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <h4 className="text-sm font-medium text-ink">Sources considered</h4>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {current.holdings.some((holding) => !holding.excludedReason) ? null : (
                  <li>No holding remains eligible.</li>
                )}
                {current.holdings
                  .filter((holding) => !holding.excludedReason)
                  .map((holding) => (
                    <li key={holding.holdingId}>
                      {holding.symbol} · {provenancePriceWord(provenance)}
                      {holding.markCents === null ? "" : ` · ${holding.markCents} cents`}
                    </li>
                  ))}
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-medium text-ink">Sources excluded</h4>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {current.excluded.length === 0 ? <li>No holding was excluded.</li> : null}
                {current.excluded.map((row) => (
                  <li key={`${row.holdingId}-${row.reasonCode}`}>
                    {row.instrumentKey} · {humanizeEngineText(row.reasonCode)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

/**
 * Loads the three objective views for the open session.
 *
 * @param netCashNeedCents - Net cash the bundles must raise, in cents.
 * @param excludedIds - Holding ids sent as never-sell filters. They are not saved.
 * @param signal - Abort signal for the in-flight requests.
 * @returns One analysis per objective. Every payload is fixture-tagged.
 * @throws Error when the session, the date, or the response is unusable.
 * Side effects: workspace and liquidation HTTP calls.
 */
async function loadAnalyses(
  netCashNeedCents: number,
  excludedIds: readonly string[],
  signal: AbortSignal,
): Promise<Partial<Record<ObjectiveId, AnalysisView>>> {
  let workspace = await fetchWorkspace();
  if (signal.aborted) return {};
  try {
    return await fetchObjectives(
      workspace.body.snapshotVersion,
      workspace.body.obligations,
      netCashNeedCents,
      excludedIds,
      signal,
    );
  } catch (error) {
    if (signal.aborted || !(error instanceof Error) || !error.message.includes("session changed")) {
      throw error;
    }
    workspace = await fetchWorkspace();
    if (signal.aborted) return {};
    return await fetchObjectives(
      workspace.body.snapshotVersion,
      workspace.body.obligations,
      netCashNeedCents,
      excludedIds,
      signal,
    );
  }
}

/**
 * One pass of the three objective requests.
 *
 * @param snapshotVersion - Counter sent as `expectedSnapshotVersion`.
 * @param obligations - Session obligations. The earliest due date is the cash date.
 * @param netCashNeedCents - Net cash the bundles must raise, in cents.
 * @param excludedIds - Holding ids sent as never-sell filters.
 * @param signal - Abort signal.
 * @returns One analysis per objective.
 * @throws Error when the date is missing, the route refuses, or provenance is unnamed.
 * Side effects: three liquidation HTTP calls.
 */
async function fetchObjectives(
  snapshotVersion: number,
  obligations: readonly { dueDate: string }[],
  netCashNeedCents: number,
  excludedIds: readonly string[],
  signal: AbortSignal,
): Promise<Partial<Record<ObjectiveId, AnalysisView>>> {
  const due = [...obligations].sort((left, right) => (left.dueDate < right.dueDate ? -1 : 1))[0]
    ?.dueDate;
  if (!due) {
    throw new Error("No obligation date is available, so no sale was modeled.");
  }
  const restrictions = excludedIds.map((holdingId) => ({ holdingId, rule: "never_sell" as const }));
  const entries = await Promise.all(
    OBJECTIVES.map(async (item) => {
      const response = await fetch("/api/liquidation", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          netCashNeedCents,
          cashNeededOn: due,
          objective: item.id,
          expectedSnapshotVersion: snapshotVersion,
          restrictions,
        }),
        signal,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = readError(payload) ?? "The modeled sale was refused.";
        throw new Error(message);
      }
      if (!isAnalysis(payload)) {
        throw new Error("The sale response did not name fixture or live provenance.");
      }
      const comparison = strategyComparisonSchema.safeParse(
        "comparison" in payload ? payload.comparison : undefined,
      );
      return [
        item.id,
        { ...payload, comparison: comparison.success ? comparison.data : undefined },
      ] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * Expandable lot math for the first bundle under the selected objective.
 *
 * @param props - The candidate returned by the engine.
 * @returns A disclosure. It does not submit anything.
 * Side effects: none.
 */
function Breakdown({ candidate }: { candidate: CandidateView }) {
  return (
    <details className="mt-4 rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-medium text-ink">
        Lot breakdown for the first bundle
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-muted">
              <th className="py-2 pr-3 font-medium">Lot</th>
              <th className="py-2 pr-3 font-medium">Units</th>
              <th className="py-2 pr-3 font-medium">Gross</th>
              <th className="py-2 pr-3 font-medium">Gain</th>
              <th className="py-2 pr-3 font-medium">Illustrative tax</th>
              <th className="py-2 pr-3 font-medium">Fees</th>
              <th className="py-2 pr-3 font-medium">Net</th>
              <th className="py-2 font-medium">Settles</th>
            </tr>
          </thead>
          <tbody>
            {candidate.legs.map((leg) => (
              <tr key={`${leg.lotId}-${leg.unitsToSell}`} className="border-t border-line">
                <td className="py-2 pr-3">
                  {leg.symbol} · {leg.lotId}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">{leg.unitsToSell}</td>
                <td className="py-2 pr-3">
                  <MoneyFigure amountCents={leg.estimatedGrossCents} size="sm" label="Gross" />
                </td>
                <td className="py-2 pr-3">
                  <MoneyFigure
                    amountCents={leg.estimatedRealizedGainCents}
                    size="sm"
                    label="Gain"
                  />
                </td>
                <td className="py-2 pr-3">
                  <MoneyFigure
                    amountCents={leg.estimatedImmediateTaxCashCents}
                    size="sm"
                    label="Tax"
                  />
                </td>
                <td className="py-2 pr-3">
                  <MoneyFigure
                    amountCents={leg.estimatedFeesAndSlippageCents}
                    size="sm"
                    label="Fees"
                  />
                </td>
                <td className="py-2 pr-3">
                  <MoneyFigure amountCents={leg.estimatedNetProceedsCents} size="sm" label="Net" />
                </td>
                <td className="py-2 font-mono tabular-nums">{leg.settleOn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-muted">
        {candidate.scoreExplanation.slice(0, 8).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {candidate.legs.some((leg) => leg.estimatedImmediateTaxCashCents === null) ? (
        <p className="mt-2 text-sm text-muted">
          Tax shows Not computed when basis is missing. That gap is not treated as zero.
        </p>
      ) : null}
      {candidate.annualizedVolatilityBefore === null ? (
        <p className="mt-2 text-sm text-muted">
          Combined historical volatility is unavailable. The screen does not invent a figure, and
          this is not a forecast.
        </p>
      ) : null}
    </details>
  );
}

/**
 * @param value - HHI or null.
 * @returns A fixed six-decimal string, or an explicit gap.
 * Side effects: none.
 */
function formatRatio(value: number | null): string {
  return value === null ? "unavailable" : value.toFixed(6);
}

/**
 * @param payload - Error JSON.
 * @returns The safe message, or null when the body is not the envelope.
 * Side effects: none.
 */
function readError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return null;
  const error = payload.error;
  if (!error || typeof error !== "object") return null;
  const code = "code" in error && typeof error.code === "string" ? error.code : null;
  const sentence = code ? policyErrorCopy(code) : null;
  if (sentence) return sentence;
  if (!("message" in error) || typeof error.message !== "string") return null;
  return humanizeEngineText(error.message);
}

/**
 * @param status - Engine evidence status.
 * @returns A short label. Scenario marks are not called a live feed.
 * Side effects: none.
 */
function evidenceLabel(status: string): string {
  if (status === "scenario_only") return "scenario marks only";
  if (status === "partial") return "partial evidence";
  if (status === "unavailable") return "evidence unavailable";
  return status.replaceAll("_", " ");
}

/**
 * @param provenance - Response provenance.
 * @returns The noun used beside a holding mark.
 * Side effects: none.
 */
function provenancePriceWord(provenance: "fixture" | "live"): string {
  return provenance === "live" ? "live quote" : "fixture mark";
}

/**
 * @param payload - Response JSON.
 * @returns True when the fields the panel reads are present and fixture-tagged.
 * Side effects: none.
 */
/**
 * Aligns liquidation tax summaries with the explanation rows.
 * Eligible rows follow feasible, non-NVDA bundles in rank order.
 *
 * @param analysis - One objective's response.
 * @returns Summaries whose tax equals that row's tax cost line.
 * Side effects: none.
 */
function saleTaxForExplanation(analysis: AnalysisView): Record<string, TaxSummaryModel> {
  const comparison = analysis.comparison;
  if (!comparison) return {};
  const usable = analysis.candidates.filter(
    (candidate) =>
      candidate.feasible && candidate.legs.every((leg) => leg.symbol.toUpperCase() !== "NVDA"),
  );
  const taxes: Record<string, TaxSummaryModel> = {};
  comparison.eligible.forEach((row, index) => {
    const summary = readTaxSummary(usable[index]?.taxSummary);
    const line = row.costBreakdown.illustrative_tax ?? row.costBreakdown.capital_gains_tax;
    if (!summary || summary.estimatedTaxCents === null || summary.estimatedTaxCents !== line)
      return;
    taxes[row.candidateId] = summary;
  });
  return taxes;
}

function CandidateTax({ value }: { value: unknown }) {
  const summary = readTaxSummary(value);
  if (!summary) return null;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <TaxSummary summary={summary} heading="Illustrative tax" />
    </div>
  );
}

/**
 * @param value - Optional `taxSummary` on a liquidation candidate.
 * @returns The summary when the fields the panel reads are present.
 * Side effects: none.
 */
function readTaxSummary(value: unknown): TaxSummaryModel | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<TaxSummaryModel>;
  if (typeof row.disclaimer !== "string" || !Array.isArray(row.lots)) return null;
  if (typeof row.grossProceedsCents !== "number") return null;
  if (typeof row.federalLongTermRate !== "number") return null;
  if (typeof row.sizesToAfterTaxNet !== "boolean") return null;
  return row as TaxSummaryModel;
}

function isAnalysis(payload: unknown): payload is AnalysisView {
  if (!payload || typeof payload !== "object") return false;
  const row = payload as Partial<AnalysisView>;
  return (
    (row.priceProvenance === "fixture" || row.priceProvenance === "live") &&
    Array.isArray(row.candidates) &&
    Array.isArray(row.holdings) &&
    Array.isArray(row.excluded) &&
    Array.isArray(row.warnings) &&
    typeof row.obligationDueOn === "string" &&
    typeof row.fundingDeadline === "string" &&
    row.assumptions !== undefined &&
    row.assumptions.lossOffsetAssumed === false
  );
}
