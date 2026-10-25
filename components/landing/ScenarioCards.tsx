/**
 * @module
 * The two public scenarios, quoted from the oracles.
 */
import { formatUsd, cents } from "@/lib/contracts";
import { ButtonLink } from "@/components/ui";

/** Oracle facts the landing cards are allowed to print. */
export interface ScenarioFacts {
  onTimeCents: number;
  delayedCents: number;
  paycheckFrom: string;
  paycheckTo: string;
  needCents: number;
  horizonDays: number;
  aprLabel: string;
}

/**
 * Autopilot and Capital Studio teasers.
 *
 * @param props - Facts from the two oracles. No designer estimates.
 * @returns Two cards linking into the demo.
 * Side effects: none.
 */
export function ScenarioCards({ facts }: { facts: ScenarioFacts }) {
  return (
    <section
      className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6"
      aria-labelledby="scenarios-heading"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        Two deep scenarios
      </p>
      <h2
        id="scenarios-heading"
        className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl"
      >
        Built for the month, and for a tuition bill.
      </h2>
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <article className="glass-card hero-rise rounded-2xl border border-line p-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-forest">Autopilot</p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
            Month-to-month autopilot
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            When a paycheck slips, Liquidity shows that the old bill plan no longer holds, and asks
            before moving a dollar.
          </p>
          <p className="mt-4 font-mono text-sm tabular-nums text-ink">
            Payroll {facts.paycheckFrom} → {facts.paycheckTo} · savings{" "}
            {formatUsd(cents(facts.onTimeCents))} → {formatUsd(cents(facts.delayedCents))}
          </p>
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
            {formatUsd(cents(facts.needCents))} tuition in {facts.horizonDays} days · cash and a lot
            sale versus an existing {facts.aprLabel} line
          </p>
        </article>
      </div>
      <div className="mt-6">
        <ButtonLink href="/demo" variant="secondary">
          Open the demo
        </ButtonLink>
      </div>
    </section>
  );
}
