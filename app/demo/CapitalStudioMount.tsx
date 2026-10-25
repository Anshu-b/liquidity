/**
 * @module
 * Capital Studio mount on `/demo`.
 *
 * `?persona=jordan` and `?studio=jordan` pass `jordan`. `?persona=ishayu` and
 * `?studio=ishayu` pass `ishayu`. This file does not restyle the studio.
 */
"use client";

import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";

/**
 * Capital Studio for the persona in the URL.
 *
 * @param props.screen - `ishayu` at `?studio=ishayu` or `?persona=ishayu`. `jordan` is the alias.
 * @returns The studio screen. It loads its own analysis.
 * Side effects: the studio's fetch and scroll lock.
 */
export function CapitalStudioMount({ screen = "jordan" }: { screen?: "jordan" | "ishayu" }) {
  return <CapitalStudio pairingScreen={screen} />;
}
