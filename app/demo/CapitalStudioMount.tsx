/**
 * @module
 * Ishayu's Capital Studio mount on `/demo`.
 *
 * `?persona=ishayu` and `?studio=ishayu` render this and pair as Ishayu.
 * `?persona=jordan` and `?studio=jordan` render the same studio and pair as
 * the `jordan` seed. This file does not restyle the studio.
 */
"use client";

import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";

/**
 * Ishayu's Capital Studio.
 *
 * @param props.screen - Pairing screen. `ishayu` when the URL asked for Ishayu. `jordan` for that alias. The seed id stays `jordan` either way.
 * @returns The Capital Studio screen. It loads its own analysis. A missing response stays on the studio's error line.
 * Side effects: the studio's fetch and scroll lock.
 */
export function CapitalStudioMount({ screen = "jordan" }: { screen?: "jordan" | "ishayu" }) {
  return <CapitalStudio pairingScreen={screen} />;
}
