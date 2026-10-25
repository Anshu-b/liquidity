/**
 * @module
 * Capital-flow diagram for a published funding analysis.
 * Types come from `@/lib/contracts/fundingAnalysis`. This folder does not declare a second one.
 */
export {
  CapitalFlowDiagram,
  CapitalFlowDiagram as CapitalFlow,
} from "@/components/jeronimo/flow/CapitalFlowDiagram";
export type { CapitalFlowDiagramProps } from "@/components/jeronimo/flow/CapitalFlowDiagram";
export {
  flowAccessibleName,
  flowKey,
  flowStrokeWidth,
  layoutCapitalFlow,
} from "@/components/jeronimo/flow/layout";
export type {
  DiagramLayout,
  ExcludedFlow,
  FlowExclusion,
  FlowSelection,
  PlacedFlow,
  PlacedNode,
} from "@/components/jeronimo/flow/layout";
export type {
  FundingAnalysis,
  FundingAnalysisCandidate,
  FundingAnalysisNode,
  FundingFlow,
  FundingFlowPhase,
} from "@/lib/contracts/fundingAnalysis";
