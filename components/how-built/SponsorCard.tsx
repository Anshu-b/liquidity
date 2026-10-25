/**
 * @module
 * One product card: logo, why it is here, and the call site.
 */
import { Reveal } from "@/components/how-built/Reveal";
import type { SponsorProfile } from "@/components/how-built/sponsors";

/**
 * A single sponsor product.
 *
 * @param props.profile - Copy and the local logo. The accent is not painted onto the mark.
 * @param props.index - Reveal delay, in card order. Ignored when motion is reduced.
 * @returns The card. A design-file link opens in a new tab.
 * Side effects: none.
 */
export function SponsorCard({ profile, index }: { profile: SponsorProfile; index: number }) {
  const facts = [
    ["Why", profile.why],
    ["Fit", profile.fit],
    ["Where", profile.where],
    ["Tradeoff", profile.tradeoff],
  ] as const;

  return (
    <Reveal delay={Math.min(index * 0.04, 0.16)}>
      <article
        id={profile.id}
        data-sponsor={profile.id}
        aria-labelledby={`${profile.id}-title`}
        className="scroll-mt-24 rounded-2xl border border-line bg-surface"
        style={{ boxShadow: `inset 3px 0 0 ${profile.accent}` }}
      >
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <div className="flex h-20 items-center justify-center rounded-xl border border-line bg-white px-4">
            {/* Official SVG files. Next's image optimizer does not accept SVG. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={profile.logo.src}
              alt={profile.logo.alt}
              width={profile.logo.width}
              height={profile.logo.height}
              data-sponsor-logo={profile.id}
              data-check-overlap=""
              className="max-h-12 w-auto max-w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p
              data-check-overlap=""
              className="font-mono text-xs uppercase tracking-[0.14em] text-muted"
            >
              {profile.path}
            </p>
            <h3
              id={`${profile.id}-title`}
              data-check-overlap=""
              className="mt-1 font-serif text-3xl tracking-tight text-ink"
            >
              {profile.href ? (
                <a
                  href={profile.href}
                  className="underline-offset-4 hover:underline focus-visible:rounded-sm"
                >
                  {profile.name}
                </a>
              ) : (
                profile.name
              )}
            </h3>
            <dl className="mt-4 space-y-3">
              {facts.map(([label, text]) => (
                <div
                  key={label}
                  className="grid gap-1 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt data-check-overlap="" className="text-sm font-semibold text-ink">
                    {label}
                  </dt>
                  <dd data-check-overlap="" className="text-sm leading-relaxed text-muted">
                    {text}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </article>
    </Reveal>
  );
}
