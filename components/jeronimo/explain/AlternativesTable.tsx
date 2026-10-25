/**
 * @module
 * Ranked list of the plans the engine actually evaluated.
 * Selecting a row reports the candidate id. The id is not printed.
 */
"use client";

import { Badge } from "@/components/ui";
import type { ExplainAlternative, ExplainStatus } from "@/components/jeronimo/explain/model";

/** Props for `AlternativesTable`. */
export interface AlternativesTableProps {
  rows: readonly ExplainAlternative[];
  /** Called with the published candidate id. */
  onSelect: (candidateId: string) => void;
}

const TONE: Record<ExplainStatus, "positive" | "neutral" | "risk"> = {
  chosen: "positive",
  costlier: "neutral",
  feasible: "neutral",
  rejected: "risk",
};

/**
 * Plans, costs, and one-line reasons.
 *
 * @param props - Rows from `explainChoice`, in display order.
 * @returns A list of buttons. Empty when the response had no candidates.
 * Side effects: `onSelect` on click or keyboard activation.
 */
export function AlternativesTable({ rows, onSelect }: AlternativesTableProps) {
  return (
    <section aria-labelledby="explain-alternatives-heading" data-testid="explain-alternatives">
      <h3 id="explain-alternatives-heading" className="text-sm font-medium text-ink">
        Plans we compared
      </h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No plans were in this response.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                data-testid="explain-alternative"
                data-status={row.status}
                onClick={() => onSelect(row.id)}
                className={`w-full rounded-xl border px-3 py-2 text-left ${
                  row.status === "chosen" ? "border-forest bg-mint/40" : "border-line bg-surface"
                }`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 flex-1 text-sm font-medium text-ink">{row.name}</span>
                  <span className="shrink-0 font-mono text-sm tabular-nums text-ink">
                    {row.costLabel}
                  </span>
                </span>
                <span className="mt-1 flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1 text-sm text-muted">{row.reason}</span>
                  <span className="shrink-0">
                    <Badge tone={TONE[row.status]}>{row.statusLabel}</Badge>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
