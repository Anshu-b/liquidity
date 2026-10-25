/**
 * @module
 * Demo route `/demo`.
 * The default screen is Jeronimo's party story. Capital Studio is
 * `?persona=jordan`, `?studio=jordan`, or Ishayu. The custom sandbox is
 * `?studio=custom` or `?persona=judge`. `?persona=alex` and `?presenter=1`
 * fall through to Jeronimo.
 */
import type { Metadata } from "next";
import { CapitalStudioMount } from "@/app/demo/CapitalStudioMount";
import { CustomSituation } from "@/components/custom-situation/CustomSituation";
import { DemoModeSwitch } from "@/components/custom-situation/DemoModeSwitch";
import { JeronimoDemo } from "@/components/jeronimo/JeronimoDemo";
import { decodeSituation, defaultSituation } from "@/lib/custom/situation";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Jeronimo's fictional party purchase, Ishayu's Capital Studio, and a sandbox you can edit. No real money moves.",
};

/**
 * Demo page.
 *
 * @param props.searchParams - `persona=jordan`, `persona=ishayu`, and `studio=jordan` open Capital Studio. `studio=custom` and `persona=judge` open the custom sandbox, and `situation` restores one. `present=1` starts Jeronimo's stage walk. `persona=alex` and `presenter=1` render Jeronimo.
 * @returns Jeronimo, Capital Studio, or the custom sandbox. There is no fourth route.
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
    situation?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const persona = firstParam(params.persona);
  const studio = firstParam(params.studio);
  const present = params.present === "1";
  const encoded = firstParam(params.situation);

  if (persona === "judge" || studio === "custom") {
    return (
      <CustomSituation
        initial={decodeSituation(encoded) ?? defaultSituation()}
        fromUrl={Boolean(encoded)}
      />
    );
  }
  if (persona === "jordan" || persona === "ishayu" || studio === "jordan" || studio === "ishayu") {
    return (
      <>
        <CapitalStudioMount />
        <DemoModeSwitch current="ishayu" placement="floating" />
      </>
    );
  }
  return (
    <>
      <JeronimoDemo initialPresentation={present} />
      <DemoModeSwitch current="jeronimo" placement="floating" />
    </>
  );
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
