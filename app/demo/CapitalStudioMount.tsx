/**
 * @module
 * The only Jordan mount on `/demo`.
 *
 * Agent C owns `components/capital-studio/CapitalStudio` and can replace that
 * implementation. This file is the single caller. It does not restyle Capital
 * Studio. Until that module is in the tree, Jordan keeps the existing studio.
 */
"use client";

import { DemoApp } from "@/components/demo/DemoApp";
import type { DemoControllerInput } from "@/components/demo/useDemoController";

/**
 * Jordan's Capital Studio.
 *
 * @param props - Alex and Jordan fixtures for the existing studio fallback.
 * @returns `<CapitalStudio />` when agent C's module is wired, otherwise the current Jordan studio.
 * Side effects: a Jordan session when the fallback opens.
 */
export function CapitalStudioMount(props: DemoControllerInput) {
  return <DemoApp initialPersona="jordan" {...props} />;
}
