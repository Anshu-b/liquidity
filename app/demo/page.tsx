/**
 * @module
 * Demo route `/demo`.
 * The default screen is Jeronimo's party story. Alex stays on `?persona=alex`
 * and `?presenter=1`. Ishayu's Capital Studio is `?persona=ishayu` or `?studio=ishayu`.
 * `?persona=jordan` and `?studio=jordan` open the same screen.
 */
import type { Metadata } from "next";
import { CapitalStudioMount } from "@/app/demo/CapitalStudioMount";
import { StoryLink } from "@/app/demo/StoryLink";
import { DemoApp } from "@/components/demo/DemoApp";
import { JeronimoDemo } from "@/components/jeronimo/JeronimoDemo";
import { alexOracle, alexPersona, jordanOracle, jordanPersona } from "@/lib/demo";

export const metadata: Metadata = {
  title: "Demo",
  description: "Jeronimo's fictional party purchase, plus Alex and Ishayu. No real money moves.",
};

/**
 * Demo page.
 *
 * @param props.searchParams - `presenter=1` keeps Alex's presenter. `persona=alex` opens Alex. `persona=ishayu`, `studio=ishayu`, `persona=jordan`, and `studio=jordan` open Capital Studio. `present=1` starts Jeronimo presentation mode.
 * @returns One of the three demo screens.
 * Side effects: none. Importing the fixtures parses them.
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
  const presenter = params.presenter === "1";
  const persona = firstParam(params.persona);
  const studio = firstParam(params.studio);
  const present = params.present === "1";
  const seeds = {
    alexSeed: alexPersona,
    alexOracle: alexOracle,
    jordanSeed: jordanPersona,
    jordanOracle: jordanOracle,
  };

  if (presenter || persona === "alex") {
    return (
      <>
        <DemoApp presenter={presenter} initialPersona="alex" {...seeds} />
        <StoryLink />
      </>
    );
  }
  if (persona === "ishayu" || persona === "jordan" || studio === "ishayu" || studio === "jordan") {
    return <CapitalStudioMount />;
  }
  return <JeronimoDemo initialPresentation={present} />;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
