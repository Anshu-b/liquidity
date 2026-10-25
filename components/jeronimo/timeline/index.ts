/**
 * @module
 * Forecast chart for a published funding analysis.
 * The readout repeats published cents. It does not interpolate a balance.
 */
export { ForecastTimeline } from "@/components/jeronimo/timeline/ForecastTimeline";
export type { ForecastTimelineProps } from "@/components/jeronimo/timeline/ForecastTimeline";
export {
  TIMELINE_POINT_CAP,
  buildTimeline,
  capDates,
} from "@/components/jeronimo/timeline/geometry";
export type {
  LaneDay,
  TimelineChart,
  TimelinePoint,
} from "@/components/jeronimo/timeline/geometry";
