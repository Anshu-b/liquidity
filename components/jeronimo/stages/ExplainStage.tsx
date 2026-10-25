/**
 * @module
 * Last stage. Why this plan won, which plans were set aside, and what the
 * response shows was checked. Nothing here claims the plan was executed.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { HowWeChose } from "@/components/jeronimo/explain";
import type { PlanChange, RecommendationView } from "@/components/jeronimo/state/model";

/**
 * Explain stage.
 *
 * @param props - The current analysis. `view` and `change` stay on the signature
 * the shell already passes. The copy is read from `analysis`.
 * @returns The choice explanation, or a waiting line before the engine answers.
 * Side effects: `onSelect` when a plan row is activated.
 */
export function ExplainStage({
  analysis,
  onSelect,
}: {
  view: RecommendationView | null;
  analysis: FundingAnalysis | null;
  change: PlanChange | null;
  onSelect: (selection: { id: string; kind: "node" | "path" | "candidate" | "time" }) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col pt-4">
      <div className="min-h-0 flex-1" data-testid="explain-stage">
        <HowWeChose
          analysis={analysis}
          onSelect={(candidateId) => onSelect({ id: candidateId, kind: "candidate" })}
        />
      </div>
    </div>
  );
}
