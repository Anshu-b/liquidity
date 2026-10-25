/**
 * @module
 * Twist between two published funding analyses.
 * The view does not re-rank candidates or invent a cost.
 */
export { TwistTransition } from "@/components/jeronimo/twist/TwistTransition";
export type { TwistTransitionProps } from "@/components/jeronimo/twist/TwistTransition";
export { describeTwist } from "@/components/jeronimo/twist/compare";
export type {
  CostDirection,
  TwistEmphasis,
  TwistSummary,
} from "@/components/jeronimo/twist/compare";
