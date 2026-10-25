/**
 * @module
 * Direct controls. Each change asks the analysis route again.
 * This stage does not price the twist locally.
 */
"use client";

import { TwistControls } from "@/components/jeronimo/shell/TwistControls";
import {
  statusLabel,
  type RecommendationView,
  type TwistInput,
} from "@/components/jeronimo/state/model";
import type { AnalysisPhase } from "@/components/jeronimo/state/useJeronimoDemo";

/**
 * Disrupt stage.
 *
 * @param props - Current twist, the recommendation on screen, and the setter.
 * @returns Five controls and the current status sentence.
 * Side effects: none beyond `onChange`, which calls the analysis route.
 */
export function DisruptStage({
  twist,
  view,
  phase,
  error,
  onChange,
}: {
  twist: TwistInput;
  view: RecommendationView | null;
  phase: AnalysisPhase;
  error: string | null;
  onChange: (patch: Partial<TwistInput>, debounceMs: number) => void;
}) {
  return (
    <div className="flex h-full flex-col justify-center gap-5" data-testid="disrupt-stage">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Disrupt</p>
        <h2 className="mt-2 font-serif text-3xl tracking-tight text-ink">Change the story.</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted" data-testid="disrupt-status">
          {view ? statusLabel(view) : "No recommendation yet. A control still asks the engine."}
          {phase === "pending" ? " Updating." : ""}
        </p>
        {error ? (
          <p className="mt-2 text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <TwistControls twist={twist} onChange={onChange} />
    </div>
  );
}
