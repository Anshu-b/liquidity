/**
 * @module
 * Last stage. The why panel, the forecast slot, and nothing that claims execution.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { ForecastTimelineSlot, type EngineSelection } from "@/components/jeronimo/shell/slots";
import { WhyPanel } from "@/components/jeronimo/shell/WhyPanel";
import type { PlanChange, RecommendationView } from "@/components/jeronimo/state/model";

/**
 * Explain stage.
 *
 * @param props - The view, the diff, and the analysis handed to the forecast slot.
 * @returns The why panel and the forecast timeline.
 * Side effects: none beyond `onSelect`.
 */
export function ExplainStage({
  view,
  analysis,
  change,
  onSelect,
}: {
  view: RecommendationView | null;
  analysis: FundingAnalysis | null;
  change: PlanChange | null;
  onSelect: (selection: EngineSelection) => void;
}) {
  return (
    <div
      className="flex h-full min-h-0 flex-col justify-center gap-4 overflow-hidden"
      data-testid="explain-stage"
    >
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Explain</p>
        <h2 className="mt-2 font-serif text-3xl tracking-tight text-ink">Why this plan?</h2>
      </div>
      <WhyPanel view={view} change={change} />
      <ForecastTimelineSlot analysis={analysis} onSelect={onSelect} />
    </div>
  );
}
