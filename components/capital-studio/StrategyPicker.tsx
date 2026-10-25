/**
 * @module
 * Recommended strategy and two alternatives. Choosing one is a radio, not an execution.
 */
"use client";

import { useRef, type KeyboardEvent } from "react";
import { usd } from "@/components/capital-studio/money";
import type { StudioStrategy } from "@/lib/demo/capitalStudio/types";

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
    <div role="radiogroup" aria-label="Funding strategies" className="grid grid-cols-3 gap-3">
      {strategies.map((strategy, index) => {
        const selected = strategy.specId === selectedSpecId;
        return (
          <button
            key={strategy.specId}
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
            className={`rounded-2xl border px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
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
                <>
                  <span className="block text-sm font-medium leading-5 text-muted">
                    Estimated cost
                  </span>
                  <span className="block font-serif text-2xl font-semibold leading-tight tabular-nums text-ink">
                    {usd(strategy.costCents)}
                  </span>
                </>
              ) : (
                <span className="block font-serif text-2xl font-semibold leading-tight text-ink">
                  Does not fund the goal
                </span>
              )}
            </span>
            <span className="mt-1 block text-sm leading-snug text-ink">{strategy.tradeoff}</span>
          </button>
        );
      })}
    </div>
  );
}
