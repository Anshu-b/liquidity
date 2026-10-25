/**
 * @module
 * Architecture route `/how-built`.
 * An essay in the product's visual system. It does not claim a sponsor call.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ArchitectureDiagram } from "@/components/how-built/ArchitectureDiagram";
import { Boundaries } from "@/components/how-built/Boundaries";
import { FormulaCard } from "@/components/how-built/FormulaCard";
import { SponsorMatrix } from "@/components/how-built/SponsorMatrix";
import { TraceExample } from "@/components/how-built/TraceExample";
import { illustrativeTaxFacts } from "@/app/illustrativeTaxCopy";
import { alexOracle } from "@/lib/demo";

export const metadata: Metadata = {
  title: "How we built it",
  description: "How Liquidity is structured, and which integrations have actually been called.",
};

const FIGMA_URL = "https://www.figma.com/design/xGGE4pCIWR49jnvTwEe6tr";

/**
 * How-built page.
 *
 * @returns The technical essay. Formula amounts come from the Alex oracle.
 * Side effects: none.
 */
export default function HowBuiltPage() {
  return (
    <article className="mx-auto w-full max-w-[1280px] space-y-14 px-4 py-14 sm:px-6 lg:py-20">
      <header className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          Technical essay
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          How Liquidity is built
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          Deterministic cents, a permissioned work graph, and sponsor adapters that stay dark until
          a real call succeeds. This page is the map of that system as it exists in the repository
          today.
        </p>
      </header>
      <ArchitectureDiagram tax={illustrativeTaxFacts()} />
      <Boundaries />
      <section aria-labelledby="lifecycle-heading">
        <h2 id="lifecycle-heading" className="text-2xl font-semibold tracking-tight text-ink">
          Event lifecycle
        </h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-4">
          {[
            ["Detect", "A scenario event changes the forecast hash."],
            [
              "Propose",
              "The engine stores a new plan. The demo shows that plan's estimatedCostCents.",
            ],
            ["Approve", "A person accepts that version. Models cannot."],
            ["Execute", "The gateway posts only after a real provider ack. Here it withholds."],
          ].map(([title, body], index) => (
            <li key={title} className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-mono text-[11px] text-forest">0{index + 1}</p>
              <h3 className="mt-2 text-sm font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>
      <FormulaCard
        figures={{
          obligationsCents: alexOracle.obligationsTotalCents,
          onTimeCents: alexOracle.onTimePayroll.netSavingsContributionCents,
          earlyTopUpCents: alexOracle.onTimePayroll.earlyTopUp.amountCents,
          afterPaycheckCents: alexOracle.onTimePayroll.remainingContributionAfterPaycheckCents,
          delayedCents: alexOracle.delayedPayroll.netSavingsContributionCents,
          horizonSavingsCents: alexOracle.delayedPayroll.horizonSavingsCents,
          horizonCheckingCents: alexOracle.delayedPayroll.horizonCheckingCents,
        }}
      />
      <TraceExample />
      <SponsorMatrix />
      <section aria-labelledby="disclosure-heading" className="max-w-3xl">
        <h2 id="disclosure-heading" className="text-2xl font-semibold tracking-tight text-ink">
          Disclosure
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Fresh Cal Hacks 13.0 implementation. Personas are fictional. This prototype does not move
          real money, place trades, originate loans, or collect a real Social Security number. Do
          not treat a fixture fingerprint as evidence of a sandbox post.
        </p>
        <ul className="mt-4 space-y-2 text-sm">
          <li>
            <a href={FIGMA_URL} className="text-forest underline-offset-2 hover:underline">
              Design file
            </a>
            <span className="text-muted">
              {" "}
              — frames for the landing page and the demo. No how-built frame.
            </span>
          </li>
          <li>
            <Link href="/" className="text-forest underline-offset-2 hover:underline">
              Product
            </Link>
          </li>
          <li className="text-muted">Devpost draft: unavailable. No URL is invented here.</li>
          <li className="text-muted">README in the repository is the running guide.</li>
        </ul>
      </section>
    </article>
  );
}
