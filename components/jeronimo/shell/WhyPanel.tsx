/**
 * @module
 * Compact explanation. Tradeoff, constraints, and the diff come from the analysis.
 * This panel does not invent a reason or show a raw identifier.
 */
"use client";

import { INFEASIBLE_HEADLINE } from "@/components/demo/decision/planCopy";
import type { PlanChange, RecommendationView } from "@/components/jeronimo/state/model";

/**
 * Why this plan.
 *
 * @param props - Parsed view and the diff against the previous recommendation.
 * @returns The panel, or a waiting line when no analysis has been applied.
 * Side effects: none.
 */
export function WhyPanel({
  view,
  change,
}: {
  view: RecommendationView | null;
  change: PlanChange | null;
}) {
  if (!view) {
    return (
      <p className="text-sm text-muted" data-testid="why-panel">
        The engine has not explained a plan.
      </p>
    );
  }
  const tradeoff = view.infeasible
    ? INFEASIBLE_HEADLINE
    : (view.why ?? "The engine did not add a one-sentence reason.");
  return (
    <section data-testid="why-panel" className="grid gap-4 lg:grid-cols-3">
      <div>
        <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Tradeoff</h3>
        <p className="mt-1 text-sm text-ink">{tradeoff}</p>
      </div>
      <div>
        <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
          Constraints honored
        </h3>
        {view.constraints.length > 0 ? (
          <ul className="mt-1 space-y-1">
            {view.constraints.map((constraint) => (
              <li key={constraint} className="text-sm text-ink">
                {constraint}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">
            No confirmed policy was listed on this response.
          </p>
        )}
      </div>
      <div>
        <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
          Original and updated
        </h3>
        {change && change.lines.length > 0 ? (
          <ul className="mt-1 space-y-1">
            {change.lines.map((line) => (
              <li key={line.label} className="text-sm text-ink">
                {line.label}: {line.previous} → {line.next}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">No earlier recommendation to compare.</p>
        )}
        <p className="mt-2 text-xs text-muted">
          These sentences are copied from the analysis response.
        </p>
      </div>
    </section>
  );
}
