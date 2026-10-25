/**
 * @module
 * Landing hero. The right-hand card is an illustration of the fixture, not a live ledger.
 */
import { formatIllustrationUsd } from "@/components/landing/format";
import { ButtonLink } from "@/components/ui";

/** Figures the hero illustration is allowed to quote. All of them are fixture cents. */
export interface HeroFigures {
  checkingCents: number;
  savingsCents: number;
  savingsFloorCents: number;
  paycheckCents: number;
  paycheckLabel: string;
  statementCents: number;
}

/**
 * Above-the-fold story.
 *
 * @param props - Illustration figures, in cents, from the fixtures. The caption does not name a persona.
 * @returns The headline, calls to action, and the labeled illustration.
 * Side effects: none.
 */
export function Hero({ figures }: { figures: HeroFigures }) {
  return (
    <section id="product" className="hero-wash">
      <div className="mx-auto grid w-full max-w-[1280px] items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:py-24">
        <div className="hero-rise">
          <h1 className="max-w-3xl font-serif text-[clamp(2.75rem,6vw,5.25rem)] leading-[1.02] tracking-tight text-ink">
            The smartest money is the money you don&apos;t have to move.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            Liquidity tracks the money available to you, protects tomorrow&apos;s obligations, and
            finds your least-cost way to pay.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/demo">Try interactive demo</ButtonLink>
            <ButtonLink href="/#how-it-works" variant="secondary">
              See how it works
            </ButtonLink>
          </div>
          <p className="mt-6 text-sm text-muted">No login · Fictional data · No real money moves</p>
        </div>
        <Illustration figures={figures} />
      </div>
    </section>
  );
}

function Illustration({ figures }: { figures: HeroFigures }) {
  return (
    <figure
      data-testid="hero-obligation"
      className="glass-card hero-rise rounded-[20px] border border-line p-4 sm:p-5"
    >
      <figcaption className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        <span>Next obligation</span>
        <span>Fictional · illustration</span>
      </figcaption>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <ul className="min-w-0 space-y-2">
          <IllustrationRow
            label="Checking"
            value={formatIllustrationUsd(figures.checkingCents)}
            detail="Confirmed balance"
          />
          <IllustrationRow
            label="Savings"
            value={formatIllustrationUsd(figures.savingsCents)}
            detail={`Above the ${formatIllustrationUsd(figures.savingsFloorCents)} floor`}
          />
          <IllustrationRow
            label="Paycheck"
            value={formatIllustrationUsd(figures.paycheckCents)}
            detail={`${figures.paycheckLabel} · unconfirmed`}
          />
        </ul>
        <svg
          viewBox="0 0 48 120"
          className="mx-auto hidden h-28 w-10 text-forest sm:block"
          aria-hidden="true"
        >
          <path
            d="M4 16 C 28 16, 28 60, 44 60"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path d="M4 60 H 44" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M4 104 C 28 104, 28 60, 44 60"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
        <div
          data-testid="hero-statement-card"
          className="w-max max-w-full rounded-2xl bg-ink p-4 text-canvas"
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-canvas/70">
            Card statement
          </p>
          <p
            data-testid="hero-statement-amount"
            className="mt-2 whitespace-nowrap font-mono text-3xl font-medium tabular-nums"
          >
            {formatIllustrationUsd(figures.statementCents)}
          </p>
          <p className="mt-2 text-sm text-canvas/70">Paying cash alone would press the floor.</p>
        </div>
      </div>
      <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-mint px-3 py-1.5 text-sm font-medium text-ink">
        <span aria-hidden="true">✓</span>
        Wait — no transfer needed today
      </p>
      <p className="mt-3 text-xs text-muted">
        Product illustration using fictional sample numbers. Not a live balance and not a bank feed.
      </p>
    </figure>
  );
}

function IllustrationRow({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <li className="rounded-xl border border-line px-3 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted">{label}</span>
        <span className="font-mono text-sm font-medium tabular-nums text-ink">{value}</span>
      </div>
      <p className="text-xs text-muted">{detail}</p>
    </li>
  );
}
