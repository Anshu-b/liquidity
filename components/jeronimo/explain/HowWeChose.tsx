/**
 * @module
 * Explain stage. Why the recommended plan won, which plans were explored,
 * and the steps the response shows were actually taken.
 */
"use client";

import { useCallback, useState } from "react";
import { ActivityDetail, ActivityLog } from "@/components/jeronimo/explain/ActivityLog";
import { AlternativesTable } from "@/components/jeronimo/explain/AlternativesTable";
import { CostChart } from "@/components/jeronimo/explain/CostChart";
import { explainChoice } from "@/components/jeronimo/explain/model";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";

/** Props for `HowWeChose`. */
export interface HowWeChoseProps {
  /** Latest analysis, or null before the engine has answered. */
  analysis: FundingAnalysis | null;
  /** Reports the published candidate id when a row is chosen. */
  onSelect: (candidateId: string) => void;
}

/**
 * How we chose this plan.
 *
 * @param props - The analysis response. Null shows a waiting line and no invented rows.
 * @returns The verdict, the ranked plans, a cost chart when the totals differ, and the activity log.
 * Side effects: `onSelect` from a row. The detail drawer toggles locally and does not fetch.
 */
export function HowWeChose({ analysis, onSelect }: HowWeChoseProps) {
  const [detailOpen, setDetailOpen] = useState(false);
  const closeDetail = useCallback(() => setDetailOpen(false), []);
  const model = analysis ? explainChoice(analysis) : null;

  return (
    <div
      className="relative flex h-full min-h-0 flex-col justify-center"
      data-testid="how-we-chose"
    >
      <style>{`@keyframes explain-rise { from { transform: translateY(4px) } to { transform: none } }`}</style>
      <div
        inert={detailOpen ? true : undefined}
        className="flex flex-col gap-4 motion-safe:[animation:explain-rise_220ms_cubic-bezier(0.22,1,0.36,1)_both]"
      >
        <div>
          <p
            data-testid="explain-kicker"
            className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink"
          >
            Explain
          </p>
          <h2 className="font-serif text-3xl tracking-tight text-ink">How we chose this</h2>
        </div>
        {model ? (
          <>
            <p data-testid="explain-verdict" className="max-w-4xl text-lg leading-snug text-ink">
              {model.verdict}
            </p>
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              <AlternativesTable rows={model.alternatives} onSelect={onSelect} />
              <div className="flex flex-col gap-2">
                {model.chart ? <CostChart chart={model.chart} /> : null}
                <ActivityLog steps={model.steps} open={detailOpen} onToggle={setDetailOpen} />
              </div>
            </div>
          </>
        ) : (
          <p data-testid="explain-empty" className="text-sm text-ink">
            The engine has not compared plans yet.
          </p>
        )}
      </div>
      {model && detailOpen ? <ActivityDetail steps={model.steps} onClose={closeDetail} /> : null}
    </div>
  );
}
