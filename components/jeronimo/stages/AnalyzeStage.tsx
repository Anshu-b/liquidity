/**
 * @module
 * Waiting stage. The trail is pending until the analysis route returns.
 * An error stays an error. This stage does not draw a successful plan.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { ThinkingTrail } from "@/components/motion";
import { Button } from "@/components/ui";
import { AnalysisSceneSlot, type EngineSelection } from "@/components/jeronimo/shell/slots";
import type { AnalysisPhase } from "@/components/jeronimo/state/useJeronimoDemo";

/**
 * Analyze stage.
 *
 * @param props - Phase, error sentence, the latest analysis, and a retry.
 * @returns The pending trail or the route's error, plus the analysis slot.
 * Side effects: none beyond `onRetry` and `onSelect`.
 */
export function AnalyzeStage({
  phase,
  error,
  analysis,
  onRetry,
  onSelect,
}: {
  phase: AnalysisPhase;
  error: string | null;
  analysis: FundingAnalysis | null;
  onRetry: () => void;
  onSelect: (selection: EngineSelection) => void;
}) {
  const pending = phase === "pending" || phase === "idle";
  return (
    <div
      className="mx-auto flex h-full min-h-0 max-w-3xl flex-col justify-center overflow-hidden"
      data-testid="analyze-stage"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Analyze</p>
      <h2 className="mt-2 font-serif text-3xl tracking-tight text-ink">
        {phase === "error" ? "The analysis did not finish." : "Looking through the ways to pay."}
      </h2>
      <ThinkingTrail
        active={pending}
        label="Asking the funding engine"
        steps={[
          "Checking, savings, and the card",
          "Protected NVIDIA holding",
          "Reserve floor and the paycheck date",
        ]}
      />
      {phase === "error" ? (
        <div className="mt-4" role="alert">
          <p className="text-sm text-error">{error ?? "The analysis did not complete."}</p>
          <Button className="mt-3" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">
          The recommendation appears when the engine returns. A missing route stays on this stage.
        </p>
      )}
      <div className="mt-6">
        <AnalysisSceneSlot analysis={analysis} onSelect={onSelect} />
      </div>
    </div>
  );
}
