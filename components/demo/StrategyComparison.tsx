/**
 * @module
 * Selected plan versus baselines and excluded instruments.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { StaggerItem, StaggerList } from "@/components/motion";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { StrategyColumnModel } from "@/components/demo/view-model/types";

const TONE_CLASS = {
  selected: "border-forest bg-mint/40",
  plain: "border-line bg-surface",
  excluded: "border-line bg-canvas",
} as const;

/**
 * Strategy cards.
 *
 * @param props - Columns from the screen model, already ordered.
 * @returns A grid. A null cost renders as "Not computed".
 * Side effects: none.
 */
export function StrategyComparison({
  strategies,
  heading = "Funding strategy comparison",
  highlightId,
}: {
  strategies: StrategyColumnModel[];
  heading?: string;
  /** Plan id named by the recovery proposal. Absent when CREAO has not named one. */
  highlightId?: string;
}) {
  return (
    <section aria-labelledby="strategy-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="strategy-heading" className="text-base font-semibold text-ink">
          {heading}
        </h3>
        <p className={eyebrowClass}>Ranked only when the engine publishes a cost</p>
      </div>
      {strategies.length === 0 ? (
        <p className="text-sm text-muted">
          No strategy columns yet. The engine has not returned a plan.
        </p>
      ) : null}
      <StaggerList className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {strategies.map((strategy) => {
          const proposed = highlightId !== undefined && strategy.id === highlightId;
          return (
            <StaggerItem
              key={strategy.id}
              className={`${panelClass} border p-4 ${TONE_CLASS[strategy.tone]} ${proposed ? "ring-2 ring-forest" : ""}`}
            >
              <p className={eyebrowClass}>{proposed ? "Proposed candidate" : strategy.eyebrow}</p>
              <h4 className="mt-2 text-sm font-semibold text-ink">{strategy.title}</h4>
              <div className="mt-3">
                <MoneyFigure
                  amountCents={strategy.cost.amountCents}
                  size="md"
                  label={`${strategy.title} cost`}
                />
              </div>
              {strategy.taxDragCents !== null ? (
                <p className="mt-2 text-sm text-muted" data-testid="tax-drag">
                  Tax drag (included){" "}
                  <MoneyFigure
                    amountCents={strategy.taxDragCents}
                    size="sm"
                    label={`${strategy.title} tax drag`}
                  />
                </p>
              ) : null}
              <p className="mt-2 text-sm leading-relaxed text-muted">{strategy.body}</p>
              <p className="mt-3 text-xs text-muted">{strategy.cost.note}</p>
            </StaggerItem>
          );
        })}
      </StaggerList>
    </section>
  );
}
