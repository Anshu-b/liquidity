/**
 * @module
 * Shared-element scope for the analysis reveal and the recommendation card.
 * Both must render inside this group for `RECOMMENDATION_LAYOUT_ID` to travel.
 */
"use client";

import type { ReactNode } from "react";
import { LayoutGroup } from "framer-motion";

/**
 * Layout scope for the Jeronimo story.
 *
 * @param props - Children that may share `RECOMMENDATION_LAYOUT_ID`.
 * @returns A Motion layout group. It does not fetch or compute.
 * Side effects: none beyond Motion's layout measurement.
 */
export function JeronimoLayoutGroup({ children }: { children: ReactNode }) {
  return <LayoutGroup id="jeronimo">{children}</LayoutGroup>;
}
