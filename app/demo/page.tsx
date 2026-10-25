/**
 * @module
 * Demo route `/demo`.
 * The default screen is Jeronimo's group dinner. Capital Studio is
 * `?persona=jordan` or `?studio=jordan`. `?persona=alex` and `?presenter=1`
 * fall through to Jeronimo.
 */
import type { Metadata } from "next";
import { CapitalStudioMount } from "@/app/demo/CapitalStudioMount";
import { JeronimoDemo } from "@/components/jeronimo/JeronimoDemo";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Jeronimo's fictional group dinner at BJ's Restaurant & Brewhouse, and Jordan's Capital Studio. No real money moves.",
};

/**
 * Demo page.
 *
 * @param props.searchParams - `persona=jordan` and `studio=jordan` open Capital Studio. `present=1` starts Jeronimo's stage walk. `persona=alex` and `presenter=1` render Jeronimo.
 * @returns Jeronimo, or Capital Studio for the Jordan routes.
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

  if (persona === "jordan" || studio === "jordan") {
    return <CapitalStudioMount />;
  }
  return <JeronimoDemo initialPresentation={present} />;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
