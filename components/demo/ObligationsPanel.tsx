/**
 * @module
 * Upcoming obligations and expected inflows.
 */
import { MoneyFigure } from "@/components/demo/MoneyFigure";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { MoneySlot, ObligationRowModel } from "@/components/demo/view-model/types";
import { Badge } from "@/components/ui";

const TONE = {
  positive: "positive",
  risk: "risk",
  neutral: "neutral",
} as const;

/**
 * Obligation strip.
 *
 * @param props - Rows and the oracle total.
 * @returns A list. Inflows are marked as inflows in the accessible name.
 * Side effects: none.
 */
export function ObligationsPanel({
  rows,
  total,
}: {
  rows: ObligationRowModel[];
  total: MoneySlot;
}) {
  return (
    <section className={`${panelClass} p-4 sm:p-5`} aria-labelledby="obligations-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="obligations-heading" className="text-base font-semibold text-ink">
          Upcoming obligations and inflows
        </h3>
        <p className="text-sm text-muted">
          Total due{" "}
          <MoneyFigure amountCents={total.amountCents} size="sm" label="Obligations total" />
        </p>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className={eyebrowClass}>{row.eyebrow}</p>
              <p className="mt-1 text-sm font-medium text-ink">{row.title}</p>
              <p className="mt-1 max-w-xl text-sm text-muted">{row.detail}</p>
            </div>
            <div className="flex items-center gap-3">
              <Badge tone={TONE[row.tone]}>{row.statusLabel}</Badge>
              <MoneyFigure
                amountCents={row.amountCents}
                size="sm"
                tone={row.signed === "in" ? "forest" : "ink"}
                sign={row.signed === "in" ? "in" : undefined}
                label={row.title}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
