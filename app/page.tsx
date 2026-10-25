/**
 * @module
 * Landing route `/`.
 * Editorial headline in Fraunces. Every dollar on the page comes from the fixtures.
 */
import type { Metadata } from "next";
import { AudienceFaq } from "@/components/landing/AudienceFaq";
import { ClosingCta } from "@/components/landing/ClosingCta";
import { Footer } from "@/components/landing/Footer";
import { Hero } from "@/components/landing/Hero";
import { ScenarioCards } from "@/components/landing/ScenarioCards";
import { TrustSection } from "@/components/landing/TrustSection";
import { WorkflowStory } from "@/components/landing/WorkflowStory";
import { formatAnnualRate, formatShortDate } from "@/components/landing/format";
import { illustrativeTaxFacts, taxAdviceAnswer } from "@/app/illustrativeTaxCopy";
import { alexOracle, alexPersona, jordanOracle } from "@/lib/demo";
import { JERONIMO_PURCHASE_CENTS, jeronimoPersona } from "@/lib/demo/jeronimo/fixture";

export const metadata: Metadata = {
  title: "The smartest money is the money you don't have to move",
  description:
    "Liquidity compares ways to fund an upcoming obligation. Fictional demo. No real money moves.",
};

/**
 * Landing page.
 *
 * @returns The product story. The illustration quotes fixture cents as whole dollars and does not name a persona.
 * Side effects: none.
 */
export default function HomePage() {
  const checking = alexPersona.accounts.find((account) => account.id === "alex-checking");
  const savings = alexPersona.accounts.find((account) => account.id === "alex-savings");
  const card = alexPersona.obligations.find((item) => item.id === "alex-card-statement");
  const invested = jeronimoPersona.accounts.find((account) => account.id === "jeronimo-brokerage");
  if (!checking?.balanceCents || !savings?.balanceCents || !card) {
    throw new Error("Alex fixture is missing the balances the landing illustration quotes.");
  }
  if (!invested?.marketValueCents) {
    throw new Error("Jeronimo fixture is missing the invested balance the landing card quotes.");
  }

  return (
    <>
      <Hero
        figures={{
          checkingCents: checking.balanceCents,
          savingsCents: savings.balanceCents,
          savingsFloorCents: alexOracle.savingsFloorCents,
          paycheckCents: alexOracle.onTimePayroll.paycheckCents,
          paycheckLabel: formatShortDate(alexOracle.onTimePayroll.paycheckDate),
          statementCents: card.amountCents,
        }}
      />
      <WorkflowStory />
      <ScenarioCards
        facts={{
          portfolioCents: invested.marketValueCents,
          purchaseCents: JERONIMO_PURCHASE_CENTS,
          needCents: jordanOracle.needCents,
          horizonDays: jordanOracle.horizonDays,
          aprLabel: formatAnnualRate(jordanOracle.sbloc.apr),
        }}
      />
      <TrustSection />
      <AudienceFaq taxAnswer={taxAdviceAnswer(illustrativeTaxFacts())} />
      <ClosingCta />
      <Footer />
    </>
  );
}
