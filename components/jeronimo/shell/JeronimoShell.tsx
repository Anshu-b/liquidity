/**
 * @module
 * Fixed single-screen shell for the Jeronimo story.
 * Ishayu's Capital Studio and the editable sandbox are one switch away.
 * The marketing footer stays underneath.
 */
"use client";

import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { DemoSwitcher } from "@/components/demo/DemoSwitcher";
import { ExtensionConnect } from "@/components/demo/ExtensionConnect";
import { PLAN_CHAT_SUGGESTIONS, PlanChat } from "@/components/plan-chat/PlanChat";
import { Button } from "@/components/ui";
import { DeveloperDrawer } from "@/components/jeronimo/shell/DeveloperDrawer";
import { EvidenceLayer } from "@/components/jeronimo/shell/EvidenceLayer";
import { StageRail } from "@/components/jeronimo/shell/StageRail";
import { JeronimoLayoutGroup } from "@/components/jeronimo/motion/JeronimoLayoutGroup";
import { AnalyzeStage } from "@/components/jeronimo/stages/AnalyzeStage";
import { TwistControls } from "@/components/jeronimo/shell/TwistControls";
import { ExplainStage } from "@/components/jeronimo/stages/ExplainStage";
import { ProblemStage } from "@/components/jeronimo/stages/ProblemStage";
import { RevealStage } from "@/components/jeronimo/stages/RevealStage";
import type { JeronimoController } from "@/components/jeronimo/state/useJeronimoDemo";
import type { EvidenceLayer as EvidenceId } from "@/components/jeronimo/state/useJeronimoDemo";

function onPresentationKey(event: ReactKeyboardEvent, demo: JeronimoController) {
  if (!demo.presentation) return;
  const tag = event.target instanceof HTMLElement ? event.target.tagName : "";
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "ArrowRight") demo.advance();
  else demo.retreat();
}

const LAYERS: { id: Exclude<EvidenceId, null>; label: string }[] = [
  { id: "lab", label: "Scenario lab" },
  { id: "tax", label: "Tax lots" },
  { id: "portfolio", label: "Portfolio" },
  { id: "alternatives", label: "Alternatives" },
];

/**
 * Composes the six stages inside one viewport.
 *
 * @param props.demo - Controller from `useJeronimoDemo`.
 * @returns The overlay. Escape closes the drawer and the evidence layer.
 * Side effects: a key listener while this shell is mounted.
 */
export function JeronimoShell({ demo }: { demo: JeronimoController }) {
  const { setDeveloperOpen, setLayer } = demo;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setDeveloperOpen(false);
      setLayer(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDeveloperOpen, setLayer]);

  const showLayers = demo.stage !== "problem" && demo.stage !== "analyze";

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-canvas text-ink"
      data-testid="jeronimo-stage"
      data-stage={demo.stage}
      tabIndex={-1}
      onKeyDown={(event) => onPresentationKey(event, demo)}
    >
      <header className="flex items-center gap-3 px-5 py-1">
        <div className="flex shrink-0 items-center gap-3">
          <div>
            <Link
              href="/"
              data-testid="wordmark"
              className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted"
            >
              Liquidity
            </Link>
            <p data-testid="fictional-demo" className="text-xs text-muted">
              Fictional demo
            </p>
          </div>
          <Link href="/" data-testid="demo-home" className="text-sm text-ink">
            Home
          </Link>
        </div>
        <div className="min-w-0 flex-1">
          <StageRail stage={demo.stage} onSelect={demo.goTo} />
        </div>
        <div className="flex shrink-0 items-center gap-3 text-sm">
          <DemoSwitcher current="jeronimo" />
          <Button variant="secondary" data-testid="reset-demo" onClick={demo.reset}>
            Reset demo
          </Button>
        </div>
      </header>
      <p className="sr-only" aria-live="polite">
        Stage {demo.stage}
      </p>
      <JeronimoLayoutGroup>
        <main className="relative min-h-0 flex-1 overflow-hidden px-5">
          {demo.stage === "problem" ? <ProblemStage onAnalyze={demo.analyze} /> : null}
          {demo.stage === "analyze" ? (
            <AnalyzeStage
              phase={demo.phase}
              error={demo.error}
              analysis={demo.fundingAnalysis}
              onRetry={demo.analyze}
              onSelect={demo.onSelect}
            />
          ) : null}
          {demo.stage === "reveal" || demo.stage === "stress" ? (
            <RevealStage
              view={demo.analysis}
              analysis={demo.fundingAnalysis}
              previous={demo.previousFundingAnalysis}
              change={demo.stage === "stress" ? demo.change : null}
              statusTestId={demo.stage === "stress" ? "stress-status" : undefined}
              controls={
                demo.stage === "stress" ? (
                  <TwistControls twist={demo.twist} onChange={demo.updateTwist} />
                ) : null
              }
              onSelect={demo.onSelect}
            />
          ) : null}
          {demo.stage === "explain" ? (
            <ExplainStage
              view={demo.analysis}
              analysis={demo.fundingAnalysis}
              change={demo.change}
              onSelect={demo.onSelect}
            />
          ) : null}
          {demo.layer ? (
            <EvidenceLayer
              layer={demo.layer}
              twist={demo.twist}
              view={demo.analysis}
              onClose={() => demo.setLayer(null)}
            />
          ) : null}
          {demo.developerOpen ? (
            <DeveloperDrawer view={demo.analysis} onClose={() => demo.setDeveloperOpen(false)} />
          ) : null}
        </main>
      </JeronimoLayoutGroup>
      <footer className="flex items-center gap-3 px-5 py-1">
        {showLayers
          ? LAYERS.map((layer) => (
              <button
                key={layer.id}
                type="button"
                data-testid={`layer-${layer.id}`}
                aria-pressed={demo.layer === layer.id}
                className={`text-xs ${demo.layer === layer.id ? "text-ink" : "text-muted"}`}
                onClick={() => demo.setLayer(demo.layer === layer.id ? null : layer.id)}
              >
                {layer.label}
              </button>
            ))
          : null}
        <div className="relative ml-auto flex items-center gap-3">
          <ExtensionConnect screen="jeronimo" placement="above" />
          <button
            type="button"
            data-testid="developer-details"
            className="text-xs text-muted"
            onClick={() => demo.setDeveloperOpen(!demo.developerOpen)}
          >
            Developer details
          </button>
        </div>
        {demo.presentation ? (
          <p className="text-xs text-muted">Arrow keys move between stages.</p>
        ) : null}
      </footer>
      {demo.stage === "reveal" || demo.stage === "stress" || demo.stage === "explain" ? (
        <PlanChat
          context={{
            screen: "jeronimo",
            stage: demo.stage,
            purchaseAmountCents: demo.twist.purchaseAmountCents,
            paycheckDate: demo.twist.paycheckDate,
            protectNvda: demo.twist.protectNvda,
            marketShock: demo.twist.marketShock,
            reserveFloorCents: demo.twist.reserveFloorCents,
          }}
          suggestions={PLAN_CHAT_SUGGESTIONS.jeronimo}
        />
      ) : null}
    </div>
  );
}
