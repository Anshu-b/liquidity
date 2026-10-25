/**
 * @module
 * Jeronimo motion primitives.
 *
 * Import from here. The pieces format and animate published figures.
 * They do not approve a plan or compute a balance.
 */
export { AnimatedNumber } from "@/components/jeronimo/motion/AnimatedNumber";
export type { AnimatedNumberProps } from "@/components/jeronimo/motion/AnimatedNumber";
export { JeronimoLayoutGroup } from "@/components/jeronimo/motion/JeronimoLayoutGroup";
export {
  formatCents,
  formatScenarioDate,
  phaseLabel,
  publishedCostLines,
} from "@/components/jeronimo/motion/format";
export type { PublishedCostLine } from "@/components/jeronimo/motion/format";
export {
  DURATION,
  EASING,
  RECOMMENDATION_LAYOUT_ID,
  REVEAL,
  motionSeconds,
  revealSchedule,
} from "@/components/jeronimo/motion/tokens";
export {
  allowsSuccessEmphasis,
  diagramMessage,
  diagramTone,
  resolveCandidate,
  withPlanPublished,
} from "@/components/jeronimo/motion/truth";
export type { DiagramTone } from "@/components/jeronimo/motion/truth";
export { usePrefersReducedMotion } from "@/components/jeronimo/motion/usePrefersReducedMotion";
