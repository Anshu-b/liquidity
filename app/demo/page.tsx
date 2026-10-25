/**
 * @module
 * Demo route `/demo`.
 * The default screen is Jeronimo's group dinner. Ishayu's Capital Studio is
 * `?persona=ishayu` or `?studio=ishayu`. `?persona=jordan` and `?studio=jordan`
 * open the same screen. `?persona=alex` and `?presenter=1` fall through to Jeronimo.
 */
import type { Metadata } from "next";
import { CapitalStudioMount } from "@/app/demo/CapitalStudioMount";
import { JeronimoDemo } from "@/components/jeronimo/JeronimoDemo";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Jeronimo's fictional group dinner at BJ's Restaurant & Brewhouse, and Ishayu's Capital Studio. No real money moves.",
};

/**
 * Demo page.
 *
 * @param props.searchParams - `persona=ishayu` and `studio=ishayu` open Capital Studio and pair as Ishayu. `persona=jordan` and `studio=jordan` are aliases and pair as the `jordan` seed. `present=1` starts Jeronimo's stage walk. `persona=alex` and `presenter=1` render Jeronimo.
 * @returns Jeronimo, or Capital Studio for the Ishayu and Jordan routes. An unknown persona renders Jeronimo.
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
  const ishayu = persona === "ishayu" || studio === "ishayu";

  if (ishayu || persona === "jordan" || studio === "jordan") {
    return <CapitalStudioMount screen={ishayu ? "ishayu" : "jordan"} />;
  }
  return <JeronimoDemo initialPresentation={present} />;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
