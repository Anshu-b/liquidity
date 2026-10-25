/**
 * @module
 * The only Jordan mount on `/demo`.
 *
 * `?persona=jordan` and `?studio=jordan` both render this. Agent C owns
 * `components/capital-studio/CapitalStudio`. This file does not restyle it.
 */
"use client";

import { CapitalStudio } from "@/components/capital-studio/CapitalStudio";

/**
 * Jordan's Capital Studio.
 *
 * @returns The merged Capital Studio screen. It loads its own analysis.
 * Side effects: the studio's fetch and scroll lock.
 */
export function CapitalStudioMount() {
  return <CapitalStudio />;
}
