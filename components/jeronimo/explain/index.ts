/**
 * @module
 * Explain stage for the Jeronimo demo.
 * The view reads `FundingAnalysis` and does not compute a cost.
 */
export { HowWeChose } from "@/components/jeronimo/explain/HowWeChose";
export type { HowWeChoseProps } from "@/components/jeronimo/explain/HowWeChose";
export { explainChoice, visibleCopy, STATUS_LABEL } from "@/components/jeronimo/explain/model";
export type {
  ExplainActivityStep,
  ExplainAlternative,
  ExplainChartModel,
  ExplainModel,
  ExplainStatus,
} from "@/components/jeronimo/explain/model";
