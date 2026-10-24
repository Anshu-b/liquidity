/**
 * @module
 * Demo route `/demo`.
 * Loads the committed fixtures on the server and hands them to the client shell.
 * No provider is called. The fictional label stays on screen.
 */
import type { Metadata } from "next";
import { DemoApp } from "@/components/demo/DemoApp";
import { alexOracle, alexPersona, jordanOracle, jordanPersona } from "@/lib/demo";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Interactive fixture demo for Alex Morgan and Jordan Lee. Fictional data. No real money moves.",
};

/**
 * Demo page.
 *
 * @returns The client demo, seeded from `@/lib/demo`.
 * Side effects: none. Importing the fixtures parses them.
 */
export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ presenter?: string | string[] }>;
}) {
  const params = await searchParams;
  const presenter = params.presenter === "1";
  return (
    <DemoApp
      presenter={presenter}
      alexSeed={alexPersona}
      alexOracle={alexOracle}
      jordanSeed={jordanPersona}
      jordanOracle={jordanOracle}
    />
  );
}
