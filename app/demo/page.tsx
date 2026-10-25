/**
 * @module
 * Demo route `/demo`.
 * The default screen is Jeronimo's party story. Capital Studio is
 * `?persona=jordan`, `?studio=jordan`, `?persona=ishayu`, or `?studio=ishayu`.
 * `?persona=alex` and `?presenter=1` fall through to Jeronimo.
 */
import type { Metadata } from "next";
import { CapitalStudioMount } from "@/app/demo/CapitalStudioMount";
import { JeronimoDemo } from "@/components/jeronimo/JeronimoDemo";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Jeronimo's fictional party purchase, and Jordan's Capital Studio. No real money moves.",
};

/**
 * Demo page.
 *
 * @param props.searchParams - `persona=jordan`, `studio=jordan`, `persona=ishayu`, and `studio=ishayu` open Capital Studio. Ishayu passes `screen="ishayu"`. `present=1` starts Jeronimo's stage walk. `persona=alex` and `presenter=1` render Jeronimo.
 * @returns Jeronimo, or Capital Studio for the Jordan and Ishayu routes.
 * Side effects: none.
 */
export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{
    presenter?: string | string[];
    persona?: string | string[];
    studio?: string | string[];
    present?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const persona = firstParam(params.persona);
  const studio = firstParam(params.studio);
  const present = params.present === "1";

  const studioScreen = capitalStudioScreen(persona, studio);
  if (studioScreen) {
    return <CapitalStudioMount screen={studioScreen} />;
  }
  return <JeronimoDemo initialPresentation={present} />;
}

function capitalStudioScreen(
  persona: string | undefined,
  studio: string | undefined,
): "jordan" | "ishayu" | null {
  if (persona === "ishayu" || studio === "ishayu") return "ishayu";
  if (persona === "jordan" || studio === "jordan") return "jordan";
  return null;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
