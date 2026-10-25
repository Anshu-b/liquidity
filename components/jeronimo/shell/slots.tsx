/**
 * @module
 * Slots for the capital-flow, analysis, and forecast views.
 *
 * Idle copy stays until a parsed `FundingAnalysis` arrives. The diagrams read
 * that object. They do not invent a flow, a candidate, or a closing balance.
 */
"use client";

import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import { AnalysisSequence } from "@/components/jeronimo/analysis/AnalysisSequence";
import { CapitalFlowDiagram } from "@/components/jeronimo/flow/CapitalFlowDiagram";
import { ForecastTimeline } from "@/components/jeronimo/timeline/ForecastTimeline";

/** What a person selected on a flow, candidate, or day. */
export interface EngineSelection {
  id: string;
  kind: "node" | "path" | "candidate" | "time";
}

/** Props the visualizations accept. `analysis` is null before the engine answers. */
export interface EngineVisualizationProps {
  analysis: FundingAnalysis | null;
  onSelect: (selection: EngineSelection) => void;
}

/**
 * Capital-flow slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns The published diagram, or idle copy when analysis is null.
 * Side effects: `onSelect` when a node or path is chosen.
 */
export function CapitalFlowSlot({ analysis, onSelect }: EngineVisualizationProps) {
  if (!analysis) {
    return (
      <Slot
        testId="capital-flow-slot"
        title="Capital flow"
        ready={false}
        message="Sources and the purchase connect here after the engine answers."
      />
    );
  }
  return (
    <div data-testid="capital-flow-slot" data-ready="true" className="h-full min-h-0">
      <CapitalFlowDiagram
        analysis={analysis}
        onSelect={(selection) => {
          if (!selection) return;
          onSelect({
            id: selection.id,
            kind: selection.type === "flow" ? "path" : "node",
          });
        }}
      />
    </div>
  );
}

/**
 * Analysis-scene slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns The published candidates, or idle copy when analysis is null.
 * Side effects: `onSelect` when a candidate row is chosen.
 */
export function AnalysisSceneSlot({ analysis, onSelect }: EngineVisualizationProps) {
  if (!analysis) {
    return (
      <Slot
        testId="analysis-scene-slot"
        title="Analysis"
        ready={false}
        message="Strategies appear here when the engine finishes."
      />
    );
  }
  return (
    <div data-testid="analysis-scene-slot" data-ready="true">
      <AnalysisSequence
        analysis={analysis}
        onSelect={(id) => onSelect({ id, kind: "candidate" })}
      />
    </div>
  );
}

/**
 * Forecast slot.
 *
 * @param props - The latest analysis and a selection callback.
 * @returns The published lanes. An empty `withPlan` is not drawn as a success.
 * Side effects: `onSelect` when a day is scrubbed.
 */
export function ForecastTimelineSlot({ analysis, onSelect }: EngineVisualizationProps) {
  if (!analysis) {
    return (
      <Slot
        testId="forecast-timeline-slot"
        title="Forecast"
        ready={false}
        message="The three-state forecast appears after the engine answers."
      />
    );
  }
  return (
    <div data-testid="forecast-timeline-slot" data-ready="true">
      <ForecastTimeline
        analysis={analysis}
        onScrub={(date) => onSelect({ id: date, kind: "time" })}
      />
    </div>
  );
}

function Slot({
  testId,
  title,
  ready,
  message,
}: {
  testId: string;
  title: string;
  ready: boolean;
  message: string;
}) {
  return (
    <div
      data-testid={testId}
      data-ready={ready ? "true" : "false"}
      className="rounded-2xl border border-line bg-surface/80 px-4 py-3"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</p>
      <p className="mt-1 text-sm text-muted">{message}</p>
    </div>
  );
}
