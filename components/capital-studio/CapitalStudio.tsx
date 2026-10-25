/**
 * @module
 * Ishayu's Capital Studio. One viewport: the question, a snapshot, the goal,
 * the funding diagram, and three strategies. Detail opens on top.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { usdWhole } from "@/components/capital-studio/money";
import type { DemoPersonaId } from "@/lib/contracts";
import { ScenarioLab } from "@/components/demo/scenario-lab/ScenarioLab";
import { PortfolioGuardrails } from "@/components/demo/PortfolioGuardrails";
import type { DemoAction } from "@/components/demo/state/types";
import type { GuardrailModel } from "@/components/demo/view-model/types";
import { DemoModeSwitch } from "@/components/custom-situation/DemoModeSwitch";
import { ExtensionConnect, type PairingScreen } from "@/components/demo/ExtensionConnect";
import { PLAN_CHAT_SUGGESTIONS, PlanChat } from "@/components/plan-chat/PlanChat";
import { Button, ButtonLink } from "@/components/ui";
import { FundingDiagram } from "@/components/capital-studio/FundingDiagram";
import { StrategyPicker } from "@/components/capital-studio/StrategyPicker";
import { DetailsDialog, SourceDialog } from "@/components/capital-studio/StudioDialogs";
import { useCapitalStudio } from "@/components/capital-studio/useCapitalStudio";
import type { StudioView } from "@/lib/demo/capitalStudio/types";

/**
 * One sentence for the 25% control. Amounts are the view's cents, formatted as dollars.
 *
 * @param studio - The latest studio view. Null while the first response is in flight.
 * @returns The idle hint, or the rerank and borrowing-room line. It does not invent a cost.
 */
function stressLine(studio: StudioView | null): string {
  if (!studio?.stress.active) {
    return "One click applies a 25% drop and reruns the ranking and the borrowing room.";
  }
  return `Borrowing room ${usdWhole(studio.stress.capacityBeforeCents)} before, ${usdWhole(studio.stress.capacityAfterCents)} after.`;
}

/**
 * Dollar text for one snapshot chip.
 *
 * @param row - Snapshot row. Amounts are integer cents. A null amount is a disclosure.
 * @returns Whole dollars. When the note is today's drawn balance, the figure is marked available.
 *   A null amount returns the note. It does not invent a balance.
 */
function chipAmount(row: StudioView["snapshot"][number]): string {
  if (row.amountCents === null) return row.note;
  const amount = usdWhole(row.amountCents);
  return row.note.endsWith("drawn today") ? `${amount} available` : amount;
}

/**
 * Full-viewport Capital Studio.
 *
 * @param props - Optional parent stress flag. When `onToggleStress` is set, that parent owns the 25% control.
 * @param props.pairingScreen - Screen named on the pairing code. Defaults to Jordan. Pass `ishayu` when this studio is showing Ishayu.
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
  pairingScreen = "jordan",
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
  /** Who is on screen. The server maps Ishayu onto Jordan's seed. */
  pairingScreen?: Extract<PairingScreen, "jordan" | "ishayu">;
}) {
  const [localStress, setLocalStress] = useState(false);
  const [excludeBorrowing, setExcludeBorrowing] = useState(false);
  const [lockedSymbol, setLockedSymbol] = useState<string | null>(null);
  /** True when the mix on screen included the symbol at the moment it was locked. */
  const [lockedWasInView, setLockedWasInView] = useState(false);
  const stressOn = onToggleStress ? stressActive : localStress;
  const { studio, pending, error } = useCapitalStudio({
    marketShockPct: stressOn ? -25 : 0,
    protectedSymbols: lockedSymbol ? [lockedSymbol] : [],
    excludeBorrowing,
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
    const siteFooter = document.querySelector("body > footer");
    const previousFooter = siteFooter instanceof HTMLElement ? siteFooter.style.display : "";
    if (siteFooter instanceof HTMLElement) siteFooter.style.display = "none";
    return () => {
      html.style.overflow = previousHtml;
      document.body.style.overflow = previousBody;
      if (siteFooter instanceof HTMLElement) siteFooter.style.display = previousFooter;
    };
  }, []);

  const featured =
    studio?.strategies.filter((strategy) => studio.featuredSpecIds.includes(strategy.specId)) ?? [];
  const selected =
    featured.find((strategy) => strategy.specId === pinnedSpec) ??
    featured.find((strategy) => strategy.recommended) ??
    featured[0] ??
    studio?.strategies.find((strategy) => strategy.recommended) ??
    null;
  const source = selected?.sources.find((row) => row.id === sourceId) ?? null;

  function toggleStress() {
    setPinnedSpec(null);
    setSourceId(null);
    if (onToggleStress) onToggleStress();
    else setLocalStress((value) => !value);
  }

  function toggleLock(symbol: string) {
    const turningOff = lockedSymbol === symbol;
    const inView = selected?.sources.some((row) => row.symbol === symbol) ?? false;
    setLockedWasInView(!turningOff && inView);
    setLockedSymbol(turningOff ? null : symbol);
    setSourceId(null);
    if (!turningOff && inView) setPinnedSpec(null);
  }

  function reset() {
    setPinnedSpec(null);
    setSourceId(null);
    setDetailsOpen(false);
    setLockedSymbol(null);
    setLockedWasInView(false);
    setExcludeBorrowing(false);
    if (stressOn) toggleStress();
  }

  function toggleBorrowing() {
    setExcludeBorrowing((value) => !value);
    setPinnedSpec(null);
    setSourceId(null);
  }

  return (
    <section
      className="demo-stage fixed inset-0 z-30 flex flex-col overflow-hidden bg-canvas text-ink"
      style={{ backgroundColor: "var(--canvas)" }}
      data-testid="capital-studio"
      aria-busy={pending}
    >
      <header
        className="flex items-start justify-between gap-4 px-6 pt-2"
        data-testid="studio-header"
        data-pair-avoid
      >
        <div className="min-w-0 flex-1">
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-muted"
            data-header-item
          >
            <span data-testid="studio-wordmark">
              <Logo />
            </span>
            <Link
              href="/"
              data-testid="studio-home"
              className="text-sm font-medium text-ink underline decoration-forest underline-offset-2"
            >
              Home
            </Link>
            <span>{studio?.personaName ?? "Ishayu"} · Capital Studio · Fictional scenario</span>
            <ExtensionConnect screen={pairingScreen} />
          </div>
          <h1
            className="mt-1 max-w-full font-serif text-xl font-semibold leading-snug tracking-tight"
            data-header-item
          >
            {studio?.question ??
              "What's the smartest way to pay $40,000 of tuition without unnecessarily selling investments, paying excessive taxes, or taking on financial risk?"}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex" data-header-item>
            <DemoModeSwitch current="ishayu" />
          </span>
          <span className="inline-flex" data-header-item>
            {onShowAlex ? (
              <Button variant="secondary" onClick={onShowAlex}>
                Alex&apos;s cash plan
              </Button>
            ) : (
              <ButtonLink href="/demo" variant="secondary">
                Back to demo
              </ButtonLink>
            )}
          </span>
          <span className="inline-flex" data-header-item>
            <Button variant="secondary" onClick={() => setDetailsOpen(true)} disabled={!studio}>
              Details
            </Button>
          </span>
          <span className="inline-flex" data-header-item>
            <Button variant="secondary" onClick={reset} data-testid="reset-studio">
              Reset
            </Button>
          </span>
        </div>
      </header>

      <div
        className="mt-1 flex flex-wrap items-center gap-2 px-6"
        data-testid="studio-chips"
        data-pair-avoid
      >
        {(studio?.snapshot ?? []).map((row) => (
          <p
            key={row.id}
            className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink"
            data-testid={row.id === "property-equity" ? "heloc-excluded" : undefined}
            data-snapshot={row.id}
          >
            <span className="font-medium">{row.label}</span> {chipAmount(row)}
            <span className="text-muted"> · {row.note}</span>
          </p>
        ))}
        <p
          className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink"
          data-testid="safe-to-spend"
        >
          <span className="font-medium">Cash above reserves:</span>{" "}
          {studio
            ? studio.safeToSpendCents === null
              ? "not computed"
              : usdWhole(studio.safeToSpendCents)
            : "…"}
        </p>
      </div>

      {error ? (
        <p className="px-6 pt-2 text-sm text-error" role="status">
          {error}
        </p>
      ) : null}
      {studio?.narrative ? (
        <p
          className="px-6 pt-1 text-sm font-medium leading-snug text-ink"
          data-testid="studio-narrative"
        >
          {studio.narrative}
        </p>
      ) : null}
      {studio?.protection.message ? (
        <p className="px-6 pt-2 text-sm text-ink" role="status" data-testid="protect-message">
          {studio.protection.message}
          {lockedSymbol && !lockedWasInView && pinnedSpec
            ? " The mix on screen did not include it, so that picture stays the same."
            : ""}
        </p>
      ) : null}

      <div className="px-6 pt-1">
        {studio && studio.diagram.length > 0 ? (
          <FundingDiagram
            strategy={selected}
            nodes={studio.diagram}
            goalCents={studio.goalCents}
            onSelectSource={setSourceId}
            proposalNote={studio.proposedNote}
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

      <div
        className="mt-1 flex flex-wrap items-center gap-2 px-6"
        role="group"
        aria-label="Constraints"
        data-testid="protect-controls"
      >
        <p className="text-sm font-medium text-ink">Constraints</p>
        <button
          type="button"
          aria-pressed={excludeBorrowing}
          data-testid="constraint-no-borrow"
          onClick={toggleBorrowing}
          className={`rounded-full border px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
            excludeBorrowing ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink"
          }`}
        >
          Don&apos;t borrow (no securities line)
        </button>
        {(studio?.holdings ?? []).map((holding) => {
          const locked = lockedSymbol === holding.symbol;
          return (
            <button
              key={holding.symbol}
              type="button"
              aria-pressed={locked}
              data-testid="protect-holding"
              data-symbol={holding.symbol}
              onClick={() => toggleLock(holding.symbol)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                locked ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink"
              }`}
            >
              {locked ? "Locked · " : ""}
              {holding.label}
            </button>
          );
        })}
      </div>

      <footer className="mt-auto flex items-center gap-4 px-6 py-2">
        <Button
          variant={stressOn ? "primary" : "secondary"}
          onClick={toggleStress}
          data-testid="stress-toggle"
          className="shrink-0 motion-reduce:transition-none"
          style={
            stressOn
              ? {
                  backgroundColor: "var(--ink)",
                  color: "var(--canvas)",
                  transition: "none",
                }
              : undefined
          }
        >
          {stressOn ? "Clear 25% drop" : "Simulate 25% market drop"}
        </Button>
        <p
          className={`min-w-0 flex-1 text-sm font-medium text-ink ${
            studio?.stress.active ? "rounded-2xl border border-copper bg-surface px-3 py-1.5" : ""
          }`}
          role="status"
          data-testid="stress-banner"
        >
          {stressLine(studio)}
        </p>
        <p className="shrink-0 text-sm text-muted" data-testid="approval-note">
          Fictional demo. {studio?.approvalNote ?? "Nothing on this screen pays the tuition."}
          {studio ? ` Needed by ${studio.goalDueLabel}.` : ""}
        </p>
      </footer>

      <PlanChat
        context={{
          screen: "ishayu",
          protectedSymbols: lockedSymbol ? [lockedSymbol] : [],
          marketShockPct: stressOn ? -25 : 0,
          excludeBorrowing,
          ...(selected ? { selectedSpecId: selected.specId } : {}),
        }}
        suggestions={PLAN_CHAT_SUGGESTIONS.ishayu}
      />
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
