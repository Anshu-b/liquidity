/**
 * @module
 * Opening stage. Checking against the portfolio, then one call to analyze.
 * The dollars are scenario inputs. This stage does not claim a funding result.
 */
"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui";
import {
  checkingSharePercent,
  entranceMs,
  plainDollars,
  problemHeadline,
  SITUATION,
} from "@/components/jeronimo/state/model";

/**
 * Problem stage.
 *
 * @param props.onAnalyze - Starts the analysis request and moves to Analyze.
 * @returns The headline, three bars, and the primary action.
 * Side effects: a short bar entrance. Reduced motion paints the bars at full width.
 */
export function ProblemStage({ onAnalyze }: { onAnalyze: () => void }) {
  const reduced = useReducedMotion() === true;
  const duration = entranceMs(reduced) / 1000;
  const share = checkingSharePercent(SITUATION.checkingCents, SITUATION.portfolioCents);
  const cashCents = SITUATION.checkingCents + SITUATION.savingsCents;

  return (
    <div
      className="mx-auto flex h-full max-w-3xl flex-col justify-center"
      data-testid="problem-stage"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">The party</p>
      <h1
        data-testid="problem-headline"
        className="mt-3 font-serif text-4xl leading-tight tracking-tight text-ink xl:text-5xl"
      >
        {problemHeadline(SITUATION.portfolioCents, SITUATION.purchaseCents)}
      </h1>
      <p className="mt-4 max-w-xl text-sm text-muted">
        Cash on hand is {plainDollars(cashCents)}. The party is{" "}
        {plainDollars(SITUATION.purchaseCents)}. Checking is {share}% of the invested balance.
      </p>
      <div
        className="mt-8 space-y-3"
        data-testid="balance-bars"
        data-entrance-ms={entranceMs(reduced)}
      >
        <BalanceBar
          label="Checking"
          amountCents={SITUATION.checkingCents}
          width={Math.max(share, 1.6)}
          delay={0}
          duration={duration}
          tone="bg-copper"
        />
        <BalanceBar
          label="Savings"
          amountCents={SITUATION.savingsCents}
          width={Math.max(
            checkingSharePercent(SITUATION.savingsCents, SITUATION.portfolioCents),
            2.2,
          )}
          delay={0.08}
          duration={duration}
          tone="bg-forest/70"
        />
        <BalanceBar
          label="Invested"
          amountCents={SITUATION.portfolioCents}
          width={100}
          delay={0.16}
          duration={duration}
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

function BalanceBar({
  label,
  amountCents,
  width,
  delay,
  duration,
  tone,
}: {
  label: string;
  amountCents: number;
  width: number;
  delay: number;
  duration: number;
  tone: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-mono text-ink">{plainDollars(amountCents)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line">
        <motion.div
          className={`h-full rounded-full ${tone}`}
          initial={{ width: duration === 0 ? `${width}%` : "0%" }}
          animate={{ width: `${width}%` }}
          transition={{ duration, delay: duration === 0 ? 0 : delay, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}
