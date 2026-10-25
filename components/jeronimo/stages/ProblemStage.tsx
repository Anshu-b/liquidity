/**
 * @module
 * Opening stage. Checking against the portfolio, then one call to analyze.
 * The dollars are scenario inputs. This stage does not claim a funding result.
 */
"use client";

import { Button } from "@/components/ui";
import {
  checkingSharePercent,
  plainDollars,
  problemHeadline,
  SITUATION,
} from "@/components/jeronimo/state/model";

/**
 * Problem stage.
 *
 * @param props.onAnalyze - Starts the analysis request and moves to Analyze.
 * @returns The headline, three bars, and the primary action.
 * Side effects: a CSS bar entrance. `prefers-reduced-motion: reduce` paints the bars at full width.
 */
export function ProblemStage({ onAnalyze }: { onAnalyze: () => void }) {
  const share = checkingSharePercent(SITUATION.checkingCents, SITUATION.portfolioCents);
  const cashCents = SITUATION.checkingCents + SITUATION.savingsCents;

  return (
    <div
      className="mx-auto flex h-full max-w-3xl flex-col justify-center"
      data-testid="problem-stage"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">The dinner</p>
      <h1
        data-testid="problem-headline"
        className="mt-3 font-serif text-4xl leading-tight tracking-tight text-ink xl:text-5xl"
      >
        {problemHeadline(SITUATION.portfolioCents, SITUATION.purchaseCents)}
      </h1>
      <p className="mt-4 max-w-xl text-sm text-muted">
        Cash on hand is {plainDollars(cashCents)}. The group dinner for about 10 people at BJ&apos;s
        Restaurant &amp; Brewhouse is {plainDollars(SITUATION.purchaseCents)}. Checking is {share}%
        of the invested balance.
      </p>
      <style>{BAR_MOTION}</style>
      <div className="mt-8 space-y-3" data-testid="balance-bars">
        <BalanceBar
          label="Checking"
          amountCents={SITUATION.checkingCents}
          width={Math.max(share, 1.6)}
          delayMs={0}
          tone="bg-copper"
        />
        <BalanceBar
          label="Savings"
          amountCents={SITUATION.savingsCents}
          width={Math.max(
            checkingSharePercent(SITUATION.savingsCents, SITUATION.portfolioCents),
            2.2,
          )}
          delayMs={80}
          tone="bg-forest/70"
        />
        <BalanceBar
          label="Invested"
          amountCents={SITUATION.portfolioCents}
          width={100}
          delayMs={160}
          tone="bg-forest"
        />
      </div>
      <div className="mt-8">
        <Button data-testid="find-plan" onClick={onAnalyze}>
          Find the smartest way to pay
        </Button>
      </div>
    </div>
  );
}

const BAR_MOTION = `
@media (prefers-reduced-motion: no-preference) {
  .jeronimo-bar {
    transform-origin: left center;
    animation: jeronimo-bar 700ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
}
@keyframes jeronimo-bar {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
`;

function BalanceBar({
  label,
  amountCents,
  width,
  delayMs,
  tone,
}: {
  label: string;
  amountCents: number;
  width: number;
  delayMs: number;
  tone: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-mono text-ink">{plainDollars(amountCents)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line">
        <div
          data-testid={`bar-${label.toLowerCase()}`}
          className={`jeronimo-bar h-full rounded-full ${tone}`}
          style={{ width: `${width}%`, animationDelay: `${delayMs}ms` }}
        />
      </div>
    </div>
  );
}
