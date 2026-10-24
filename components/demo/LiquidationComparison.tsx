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
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import { fetchWorkspace } from "@/lib/api/client";
import type { DemoPersonaId } from "@/lib/contracts";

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
  priceProvenance: "fixture";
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
  priceProvenance: "fixture";
  marketDataStatus: string;
  obligationDueOn: string;
  fundingDeadline: string;
  candidates: CandidateView[];
  excluded: { instrumentKey: string; holdingId: string; reasonCode: string }[];
  warnings: string[];
  holdings: HoldingView[];
  assumptions: { lossOffsetAssumed: boolean; fixedFeeCents: number };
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
          error instanceof Error ? error.message : "The modeled sale could not be loaded.",
        );
      }
    })();
    return () => controller.abort();
  }, [personaId, snapshotVersion, netCashNeedCents, excludedIds]);

  if (personaId !== "jordan") {
    return (
      <section className={`${panelClass} p-4 sm:p-5`} data-testid="liquidation-comparison">
        <h3 className="text-base font-semibold text-ink">Modeled sale comparison</h3>
        <p className="mt-2 text-sm text-muted">
          Sale modeling is shown for Jordan. Alex&apos;s plan does not sell investments, and nothing
          on this screen is an order.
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

  return (
    <section className={`${panelClass} p-4 sm:p-5`} data-testid="liquidation-comparison">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={eyebrowClass}>Simulated analysis</p>
          <h3 className="mt-1 text-base font-semibold text-ink">Modeled sale comparison</h3>
        </div>
        <Badge tone="neutral">Scenario valuation</Badge>
      </div>
      <p className="mt-2 text-sm text-muted">
        These alternatives are computed from fixture marks. They are not live quotes, and no
        investment is sold. Loss offset is off. Illustrative tax is not tax advice.
      </p>
      {status === "loading" ? (
        <p className="mt-3 text-sm text-muted" role="status">
          Modeling sale alternatives from the fixture marks.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-3 text-sm text-copper" role="status">
          {message}
        </p>
      ) : null}
      {current ? (
        <>
          <p className="mt-3 text-sm text-muted">
            Obligation date {current.obligationDueOn}. Cash must be available by{" "}
            {current.fundingDeadline} after the payment buffer. Evidence:{" "}
            {current.marketDataStatus.replaceAll("_", " ")}. Fees in this view are{" "}
            {current.assumptions.fixedFeeCents} cents.
          </p>
          <fieldset className="mt-4">
            <legend className={eyebrowClass}>Leave out of this analysis</legend>
            <p className="mt-1 text-sm text-muted">
              A checked holding is passed as a never-sell filter for this request only. It is not a
              saved policy.
            </p>
            <ul className="mt-2 space-y-2">
              {current.holdings.map((holding) => (
                <li key={holding.holdingId} className="flex flex-wrap items-center gap-2 text-sm">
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
                    priceStatus={holding.priceStatus}
                    volatility={holding.annualizedVolatility}
                  />
                  {holding.excludedReason ? (
                    <Badge tone="risk">{holding.excludedReason.replaceAll("_", " ")}</Badge>
                  ) : null}
                </li>
              ))}
            </ul>
          </fieldset>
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
              These objectives land on the same modeled sale. The fixture inputs do not support a
              different alternative.
            </p>
          ) : null}
          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            {shown.map((candidate, index) => (
              <article key={candidate.id} className="rounded-xl border border-line p-3">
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
                    Shortfall {candidate.fundingShortfallCents} cents. This bundle is not funded.
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          {shown[0] ? <Breakdown candidate={shown[0]} /> : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <h4 className="text-sm font-medium text-ink">Sources considered</h4>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {current.holdings
                  .filter((holding) => !holding.excludedReason)
                  .map((holding) => (
                    <li key={holding.holdingId}>
                      {holding.symbol} · scenario mark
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
                    {row.instrumentKey} · {row.reasonCode.replaceAll("_", " ")}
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
  const workspace = await fetchWorkspace();
  if (signal.aborted) return {};
  const due = [...workspace.body.obligations].sort((left, right) =>
    left.dueDate < right.dueDate ? -1 : 1,
  )[0]?.dueDate;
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
          expectedSnapshotVersion: workspace.body.snapshotVersion,
          restrictions,
        }),
        signal,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = readError(payload) ?? "The modeled sale was refused.";
        throw new Error(message);
      }
      if (!isAnalysis(payload) || payload.priceProvenance !== "fixture") {
        throw new Error("The sale response did not carry fixture provenance.");
      }
      return [item.id, payload] as const;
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
      {candidate.annualizedVolatilityBefore === null ? (
        <p className="mt-2 text-sm text-muted">
          Combined historical volatility is unavailable for this fixture. That is not a forecast.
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
  if (!error || typeof error !== "object" || !("message" in error)) return null;
  return typeof error.message === "string" ? error.message : null;
}

/**
 * @param payload - Response JSON.
 * @returns True when the fields the panel reads are present and fixture-tagged.
 * Side effects: none.
 */
function isAnalysis(payload: unknown): payload is AnalysisView {
  if (!payload || typeof payload !== "object") return false;
  const row = payload as Partial<AnalysisView>;
  return (
    row.priceProvenance === "fixture" &&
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
