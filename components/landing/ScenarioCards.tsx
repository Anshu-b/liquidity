/**
 * @module
 * The two public scenarios, quoted from the fixtures, plus the judge sandbox.
 */
import Link from "next/link";
import { formatIllustrationUsd } from "@/components/landing/format";
import { ButtonLink } from "@/components/ui";

/** Fixture facts the landing cards are allowed to print. Amounts are integer cents. */
export interface ScenarioFacts {
  portfolioCents: number;
  purchaseCents: number;
  needCents: number;
  horizonDays: number;
  aprLabel: string;
}

/**
 * Jeronimo and Capital Studio teasers.
 *
 * @param props - Facts from the fixtures. No designer estimates.
 * @returns Two cards for Jeronimo and Capital Studio, and a text link to the judge sandbox.
 *   The eyebrow does not say there are only two demos.
 * Side effects: none.
 */
export function ScenarioCards({ facts }: { facts: ScenarioFacts }) {
  return (
    <section
      className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6"
      aria-labelledby="scenarios-heading"
      data-testid="scenario-cards"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Try it</p>
      <h2
        id="scenarios-heading"
        className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl"
      >
        Built for the month, and for a tuition bill.
      </h2>
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <article className="glass-card hero-rise rounded-2xl border border-line p-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-forest">Jeronimo</p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight text-ink">The dinner</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Cash on hand is a small slice of what is invested. The demo asks which pool should cover
            a group dinner for about 10 people at BJ&apos;s Restaurant &amp; Brewhouse. Nothing
            moves until a person agrees.
          </p>
          <p className="mt-4 font-mono text-sm tabular-nums text-ink">
            {formatIllustrationUsd(facts.portfolioCents)} invested · group dinner{" "}
            {formatIllustrationUsd(facts.purchaseCents)}
          </p>
          <div className="mt-6">
            <ButtonLink href="/demo" variant="secondary">
              Open Jeronimo
            </ButtonLink>
          </div>
        </article>
        <article
          className="glass-card hero-rise rounded-2xl border border-line p-6"
          style={{ animationDelay: "80ms" }}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-forest">
            Capital Studio
          </p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Tuition payment</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Ishayu&apos;s fictional spring tuition. Compare cash, a tax-aware asset sale, and credit
            already on the books. Hypothetical borrowing stays out of the feasible set.
          </p>
          <p className="mt-4 font-mono text-sm tabular-nums text-ink">
            {formatIllustrationUsd(facts.needCents)} tuition in {facts.horizonDays} days · cash and
            a lot sale versus an existing {facts.aprLabel} line
          </p>
          <div className="mt-6">
            <ButtonLink href="/demo?studio=jordan" variant="secondary">
              Open Capital Studio
            </ButtonLink>
          </div>
        </article>
      </div>
      <p className="mt-6 text-sm text-muted">
        <Link
          href="/demo?studio=custom"
          data-testid="judge-sandbox-link"
          className="text-forest underline decoration-forest/40 underline-offset-4 hover:decoration-forest"
        >
          Or test your own numbers in the judge sandbox
        </Link>
      </p>
    </section>
  );
}
