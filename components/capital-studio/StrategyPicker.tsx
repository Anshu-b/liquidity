/**
 * @module
 * Recommended strategy and two alternatives. Choosing one is a radio, not an execution.
 */
"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { usd } from "@/components/capital-studio/money";
import type { StudioBorrowing, StudioStrategy } from "@/lib/demo/capitalStudio/types";

/**
 * Three funded strategies from the engine order.
 *
 * @param props - Featured strategies, the selected spec, and a setter.
 * @returns A radiogroup. Arrow keys move the selection. It does not reprice.
 * Side effects: none beyond the setter.
 */
export function StrategyPicker({
  strategies,
  selectedSpecId,
  onSelect,
}: {
  strategies: readonly StudioStrategy[];
  selectedSpecId: string | null;
  onSelect: (specId: string) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [math, setMath] = useState<StudioBorrowing | null>(null);
  function move(event: KeyboardEvent, index: number) {
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index - 1
          : null;
    if (next === null) return;
    event.preventDefault();
    const target = strategies[(next + strategies.length) % strategies.length];
    if (!target) return;
    onSelect(target.specId);
    refs.current[(next + strategies.length) % strategies.length]?.focus();
  }
  return (
    <>
      <div
        role="radiogroup"
        aria-label="Funding strategies"
        className={`grid gap-2 ${strategies.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {strategies.map((strategy, index) => {
          const selected = strategy.specId === selectedSpecId;
          return (
            <div key={strategy.specId} className="flex min-w-0 flex-col">
              <button
                ref={(node) => {
                  refs.current[index] = node;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                data-testid="strategy-option"
                data-spec={strategy.specId}
                data-funded={strategy.funded ? "true" : "false"}
                onClick={() => onSelect(strategy.specId)}
                onKeyDown={(event) => move(event, index)}
                className={`rounded-2xl border px-3 py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                  selected ? "border-forest bg-surface" : "border-line bg-surface/80"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-muted">
                    {strategy.recommended ? "Recommended" : "Alternative"}
                  </span>
                  {strategy.riskierUnderStress ? (
                    <span className="text-sm text-copper">Riskier under the drop</span>
                  ) : strategy.unchangedUnderStress && !strategy.recommended ? (
                    <span className="text-sm text-muted">Same mix, stressed prices</span>
                  ) : null}
                </span>
                <span
                  className="mt-1 block text-base font-semibold text-ink"
                  data-testid="strategy-title"
                >
                  {strategy.title}
                </span>
                <span className="mt-1 block" data-testid="strategy-cost">
                  {strategy.funded && strategy.costCents !== null ? (
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium leading-5 text-muted">
                        Estimated cost
                      </span>
                      <span className="font-serif text-xl font-semibold leading-tight tabular-nums text-ink">
                        {usd(strategy.costCents)}
                      </span>
                    </span>
                  ) : (
                    <span className="block font-serif text-xl font-semibold leading-tight text-ink">
                      Does not fund the goal
                    </span>
                  )}
                </span>
                {strategy.explanation ? (
                  <span
                    className="mt-1 block text-sm leading-tight text-ink"
                    data-testid="strategy-explanation"
                  >
                    {strategy.explanation}
                  </span>
                ) : null}
                {strategy.borrowing ? (
                  <span
                    className="mt-1 block text-sm leading-tight text-ink"
                    data-testid="borrow-summary"
                  >
                    {strategy.borrowing.summary}
                  </span>
                ) : null}
              </button>
              {strategy.borrowing ? (
                <button
                  type="button"
                  data-testid="borrow-math-toggle"
                  data-borrow-spec={strategy.specId}
                  className="mt-1 self-start text-sm font-medium text-forest underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  onClick={() => setMath(strategy.borrowing)}
                >
                  How this is calculated
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {math ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMath(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="borrow-math-title"
            data-testid="borrow-math"
            className="w-full max-w-lg rounded-3xl border border-line bg-surface p-5 text-ink"
            onKeyDown={(event) => {
              if (event.key === "Escape") setMath(null);
            }}
          >
            <h2 id="borrow-math-title" className="font-serif text-2xl font-semibold">
              How this is calculated
            </h2>
            <p className="mt-3 text-base leading-snug" data-testid="borrow-formula">
              {math.formula}
            </p>
            <p className="mt-3 text-base leading-snug" data-testid="borrow-repayment">
              {math.repayment}
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                className="inline-flex items-center justify-center rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-mint"
                onClick={() => setMath(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
