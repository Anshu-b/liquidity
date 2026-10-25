/**
 * @module
 * The signature funding flow: savings into checking, then the obligation.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { StaggerGroup, StaggerCard } from "@/components/motion";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { WorkRowModel } from "@/components/demo/view-model/types";

/**
 * Visual stack of the live work rows.
 *
 * @param props - Non-invalidated work, plus a pulse flag for the replan.
 * @returns A flow graphic. It does not move money.
 * Side effects: none.
 */
export function FundingStack({ works, pulse }: { works: WorkRowModel[]; pulse: boolean }) {
  const live = works.filter((work) => !work.invalidated);
  return (
    <section className={`${panelClass} p-4 sm:p-5`} aria-label="Funding flow">
      <p className={eyebrowClass}>Funding flow</p>
      <StaggerGroup className="mt-4 space-y-3">
        {live.map((work, index) => (
          <StaggerCard key={work.id} className="flex items-center gap-3">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint font-mono text-xs text-ink ${pulse ? "live-pulse" : ""}`}
              aria-hidden="true"
            >
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{work.title}</p>
              <p className="truncate text-xs text-muted">{work.statusLabel}</p>
            </div>
            <MoneyFigure amountCents={work.amountCents} size="sm" label={work.title} />
          </StaggerCard>
        ))}
      </StaggerGroup>
      <p className="mt-4 text-xs text-muted">
        Savings converge on checking before the bill. The headline total counts. These rows stay on
        the engine figure. A pulse marks a fresh replan.
      </p>
    </section>
  );
}
