/**
 * @module
 * Slots for the capital-flow, analysis, and forecast views.
 *
 * Agent F owns `components/jeronimo/flow`, `analysis`, and `timeline`.
 * These placeholders take the same props: a `FundingAnalysis` and a selection
 * callback. Swap the body for F's component when that file exists.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";

/** What a person selected on a flow, candidate, or day. */
export interface EngineSelection {
  id: string;
  kind: "node" | "path" | "candidate" | "time";
}

/** Props F's visualizations accept. `analysis` is null before the engine answers. */
export interface EngineVisualizationProps {
  analysis: FundingAnalysis | null;
  onSelect: (selection: EngineSelection) => void;
}

/**
 * Capital-flow slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns A quiet placeholder. It does not draw invented flows.
 * Side effects: none beyond `onSelect` when a later diagram handles a click.
 */
export function CapitalFlowSlot({ analysis }: EngineVisualizationProps) {
  return (
    <Slot
      testId="capital-flow-slot"
      title="Capital flow"
      ready={analysis !== null}
      idle="Sources and the purchase connect here after the engine answers."
      done="The engine returned a plan. The flow diagram reads that result."
    />
  );
}

/**
 * Analysis-scene slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns A quiet placeholder. Rejected rows are not invented here.
 * Side effects: none.
 */
export function AnalysisSceneSlot({ analysis }: EngineVisualizationProps) {
  return (
    <Slot
      testId="analysis-scene-slot"
      title="Analysis"
      ready={analysis !== null}
      idle="Strategies appear here when the engine finishes."
      done={
        analysis?.status === "infeasible"
          ? "The engine found no feasible strategy."
          : "The engine returned the strategies below."
      }
    />
  );
}

/**
 * Forecast slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns A quiet placeholder. An empty optimized lane is not drawn as a success.
 * Side effects: none.
 */
export function ForecastTimelineSlot({ analysis }: EngineVisualizationProps) {
  const emptyPlan = analysis !== null && analysis.timeline.withPlan.length === 0;
  return (
    <Slot
      testId="forecast-timeline-slot"
      title="Forecast"
      ready={analysis !== null}
      idle="The three-state forecast appears after the engine answers."
      done={
        emptyPlan
          ? "The optimized lane is empty. There is no feasible plan to draw."
          : "Baseline, purchase, and plan lanes are in the engine timeline."
      }
    />
  );
}

function Slot({
  testId,
  title,
  ready,
  idle,
  done,
}: {
  testId: string;
  title: string;
  ready: boolean;
  idle: string;
  done: string;
}) {
  return (
    <div
      data-testid={testId}
      data-ready={ready ? "true" : "false"}
      className="rounded-2xl border border-line bg-surface/80 px-4 py-3"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</p>
      <p className="mt-1 text-sm text-muted">{ready ? done : idle}</p>
    </div>
  );
}
