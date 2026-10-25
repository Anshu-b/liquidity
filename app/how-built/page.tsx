/**
 * @module
 * Architecture route `/how-built`.
 * Two parts: how the engine decides, then the products this repository actually uses.
 */
import type { Metadata } from "next";
import { ArchitectureSection } from "@/components/how-built/ArchitectureSection";
import { SponsorCard } from "@/components/how-built/SponsorCard";
import { sponsorProfiles } from "@/components/how-built/sponsors";

export const metadata: Metadata = {
  title: "How we built it",
  description: "How Liquidity decides which money to use, and the products wired into that path.",
};

/**
 * How-built page.
 *
 * @returns The architecture section and one card per product in use.
 * Side effects: none.
 */
export default function HowBuiltPage() {
  const sponsors = sponsorProfiles();
  return (
    <article className="mx-auto w-full max-w-[1120px] px-4 pb-24 pt-14 sm:px-6 lg:pt-20">
      <header className="max-w-3xl">
        <p
          data-check-overlap=""
          className="font-mono text-xs uppercase tracking-[0.16em] text-forest"
        >
          How we built it
        </p>
        <h1
          data-check-overlap=""
          className="mt-3 font-serif text-[2.75rem] leading-[1.05] tracking-tight text-ink sm:text-6xl"
        >
          One function prices the plan.
        </h1>
        <p data-check-overlap="" className="mt-5 text-lg leading-relaxed text-muted">
          Liquidity is a Next.js app around a pure TypeScript engine. The demos call that engine. A
          model may explain the result or propose another look. It does not approve, and it does not
          invent a balance.
        </p>
        <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <a
            data-check-overlap=""
            className="text-forest underline-offset-4 hover:underline"
            href="#architecture"
          >
            Architecture
          </a>
          <a
            data-check-overlap=""
            className="text-forest underline-offset-4 hover:underline"
            href="#used"
          >
            What we used
          </a>
        </nav>
      </header>

      <div className="mt-16 lg:mt-20">
        <ArchitectureSection />
      </div>

      <section id="used" aria-labelledby="used-heading" className="mt-20 scroll-mt-24 lg:mt-28">
        <h2
          id="used-heading"
          data-check-overlap=""
          className="font-serif text-3xl tracking-tight text-ink sm:text-4xl"
        >
          What we used
        </h2>
        <p data-check-overlap="" className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
          Five products show up in the code or in the design file the screens were built from. Each
          card is a call site.
        </p>
        <div className="mt-8 space-y-5">
          {sponsors.map((profile, index) => (
            <SponsorCard key={profile.id} profile={profile} index={index} />
          ))}
        </div>
      </section>
    </article>
  );
}
