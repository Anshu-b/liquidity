/**
 * @module
 * Jordan Lee's Capital Studio. One viewport: the question, a snapshot, the goal,
 * the funding diagram, and three strategies. Detail opens on top.
 */
"use client";

import { useEffect, useState } from "react";
import { usd } from "@/components/capital-studio/money";
import type { DemoPersonaId } from "@/lib/contracts";
import { ScenarioLab } from "@/components/demo/scenario-lab/ScenarioLab";
import { PortfolioGuardrails } from "@/components/demo/PortfolioGuardrails";
import type { DemoAction } from "@/components/demo/state/types";
import type { GuardrailModel } from "@/components/demo/view-model/types";
import { Button, ButtonLink } from "@/components/ui";
import { FundingDiagram } from "@/components/capital-studio/FundingDiagram";
import { StrategyPicker } from "@/components/capital-studio/StrategyPicker";
import { DetailsDialog, SourceDialog } from "@/components/capital-studio/StudioDialogs";
import { useCapitalStudio } from "@/components/capital-studio/useCapitalStudio";

/**
 * Full-viewport Capital Studio.
 *
 * @param props - Optional parent stress flag. When `onToggleStress` is set, that parent owns the 25% control.
 * @returns The studio. It fetches `POST /api/capital-studio` and does not execute a plan.
 * Side effects: locks document scrolling while mounted, and aborts a stale fetch on change.
 */
export function CapitalStudio({
  stressActive = false,
  onToggleStress,
  onShowAlex,
  guardrails = null,
  dispatch,
  scenario = null,
}: {
  /** True when the surrounding demo already applied the 25% drop. */
  stressActive?: boolean;
  /** Parent toggle. Omit on the standalone studio route. */
  onToggleStress?: () => void;
  /** Returns to Alex when this studio covers the demo shell. */
  onShowAlex?: () => void;
  guardrails?: GuardrailModel | null;
  dispatch?: (action: DemoAction) => void;
  scenario?: { personaId: DemoPersonaId; snapshotVersion: number } | null;
}) {
  const [localStress, setLocalStress] = useState(false);
  const stressOn = onToggleStress ? stressActive : localStress;
  const { studio, pending, error } = useCapitalStudio({
    marketShockPct: stressOn ? -25 : 0,
  });
  const [pinnedSpec, setPinnedSpec] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const previousHtml = html.style.overflow;
    const previousBody = document.body.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      html.style.overflow = previousHtml;
      document.body.style.overflow = previousBody;
    };
  }, []);

  const featured =
    studio?.strategies.filter((strategy) => studio.featuredSpecIds.includes(strategy.specId)) ?? [];
  const selected =
    featured.find((strategy) => strategy.specId === pinnedSpec) ??
    featured.find((strategy) => strategy.recommended) ??
    featured[0] ??
    null;
  const source = selected?.sources.find((row) => row.id === sourceId) ?? null;

  function toggleStress() {
    setPinnedSpec(null);
    setSourceId(null);
    if (onToggleStress) onToggleStress();
    else setLocalStress((value) => !value);
  }

  function reset() {
    setPinnedSpec(null);
    setSourceId(null);
    setDetailsOpen(false);
    if (stressOn) toggleStress();
  }

  return (
    <section
      className="demo-stage fixed inset-0 z-30 flex flex-col overflow-hidden bg-canvas text-ink"
      data-testid="capital-studio"
      aria-busy={pending}
    >
      <header className="flex items-start justify-between gap-4 px-6 pt-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted">
            {studio?.personaName ?? "Jordan Lee"} · Capital Studio · Fictional scenario
          </p>
          <h1 className="mt-1 max-w-5xl font-serif text-2xl font-semibold leading-snug tracking-tight">
            {studio?.question ??
              "What's the smartest way to access $40,000 without unnecessarily sacrificing investments, paying excessive taxes, or taking on financial risk?"}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onShowAlex ? (
            <Button variant="secondary" onClick={onShowAlex}>
              Alex&apos;s cash plan
            </Button>
          ) : (
            <ButtonLink href="/demo" variant="secondary">
              Back to demo
            </ButtonLink>
          )}
          <Button variant="secondary" onClick={() => setDetailsOpen(true)} disabled={!studio}>
            Details
          </Button>
          <Button variant="secondary" onClick={reset} data-testid="reset-studio">
            Reset
          </Button>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap items-center gap-2 px-6">
        {(studio?.snapshot ?? []).map((row) => (
          <p
            key={row.id}
            className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink"
          >
            <span className="font-medium">{row.label}</span>{" "}
            {row.amountCents === null ? row.note : usd(row.amountCents)}
            <span className="text-muted"> · {row.note}</span>
          </p>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-6 text-sm">
        <p data-testid="heloc-excluded">
          {studio?.helocDisclosure ?? "Home equity is not an existing facility."}
        </p>
        <p data-testid="safe-to-spend">
          Spendable cash without a sale{" "}
          {studio
            ? studio.safeToSpendCents === null
              ? "not computed"
              : usd(studio.safeToSpendCents)
            : "…"}
        </p>
        <p className="text-muted">{studio?.proposedNote}</p>
      </div>

      {error ? (
        <p className="px-6 pt-2 text-sm text-error" role="status">
          {error}
        </p>
      ) : null}
      {studio?.stress.active ? (
        <p className="px-6 pt-2 text-sm text-ink" role="status" data-testid="stress-banner">
          {studio.stress.outcome === "reranked"
            ? "Reranked under a 25% drop."
            : "Informational stress. The recommendation did not change."}{" "}
          {studio.stress.note}
        </p>
      ) : null}
      {studio?.protection.message ? (
        <p className="px-6 pt-2 text-sm text-ink" role="status">
          {studio.protection.message}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 px-6 py-3">
        {selected ? (
          <FundingDiagram
            strategy={selected}
            goalCents={studio?.goalCents ?? 0}
            onSelectSource={setSourceId}
          />
        ) : (
          <p className="text-base text-muted" role="status">
            {pending ? "Computing the funding mix." : "The funding mix is not available."}
          </p>
        )}
      </div>

      {featured.length > 0 ? (
        <div className="px-6">
          <StrategyPicker
            strategies={featured}
            selectedSpecId={selected?.specId ?? null}
            onSelect={(specId) => {
              setPinnedSpec(specId);
              setSourceId(null);
            }}
          />
        </div>
      ) : null}

      <footer className="flex items-center justify-between gap-3 px-6 py-3">
        <p className="text-sm text-muted">
          {studio
            ? `Needed by ${studio.goalDueLabel}. As of ${studio.asOfLabel}.`
            : "Loading the scenario."}
        </p>
        <Button
          variant={stressOn ? "primary" : "secondary"}
          onClick={toggleStress}
          data-testid="stress-toggle"
        >
          {stressOn ? "Clear 25% drop" : "Simulate 25% market drop"}
        </Button>
      </footer>

      <SourceDialog source={source} onClose={() => setSourceId(null)} />
      {detailsOpen && studio ? (
        <DetailsDialog
          studio={studio}
          strategy={selected}
          onClose={() => setDetailsOpen(false)}
          extra={
            <>
              {guardrails && dispatch ? (
                <PortfolioGuardrails guardrails={guardrails} dispatch={dispatch} />
              ) : null}
              {scenario ? (
                <ScenarioLab
                  personaId={scenario.personaId}
                  snapshotVersion={scenario.snapshotVersion}
                  layout="panel"
                />
              ) : null}
            </>
          }
        />
      ) : null}
    </section>
  );
}
