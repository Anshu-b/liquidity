/**
 * @module
 * Layer 2. Scenario inputs, tax notes, opening books, and the other candidates.
 * Closed by default. Nothing here is a second funding result.
 */
"use client";

import { formatScenarioDate } from "@/components/jeronimo/motion/format";
import {
  plainDollars,
  SITUATION,
  type RecommendationView,
  type TwistInput,
} from "@/components/jeronimo/state/model";
import type { EvidenceLayer as EvidenceId } from "@/components/jeronimo/state/useJeronimoDemo";

const TITLE: Record<Exclude<EvidenceId, null>, string> = {
  lab: "Scenario lab",
  tax: "Tax lots",
  portfolio: "Portfolio",
  alternatives: "Alternatives",
};

/**
 * One expanded evidence panel.
 *
 * @param props - Which panel, the twist inputs, and the current view.
 * @returns A compact overlay. `onClose` hides it.
 * Side effects: none beyond `onClose`.
 */
export function EvidenceLayer({
  layer,
  twist,
  view,
  onClose,
}: {
  layer: Exclude<EvidenceId, null>;
  twist: TwistInput;
  view: RecommendationView | null;
  onClose: () => void;
}) {
  return (
    <div
      data-testid="evidence-layer"
      data-layer={layer}
      className="absolute inset-x-5 bottom-0 rounded-2xl border border-line bg-surface p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">{TITLE[layer]}</h2>
        <button type="button" className="text-xs text-muted" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mt-2 text-sm text-ink">{body(layer, twist, view)}</div>
    </div>
  );
}

function body(
  layer: Exclude<EvidenceId, null>,
  twist: TwistInput,
  view: RecommendationView | null,
) {
  if (layer === "lab") {
    return (
      <p>
        These inputs are sent to the analysis route. Purchase{" "}
        {plainDollars(twist.purchaseAmountCents)}, paycheck {formatScenarioDate(twist.paycheckDate)}, NVIDIA{" "}
        {twist.protectNvda ? "locked" : "sellable"}, market shock{" "}
        {Math.round(twist.marketShock * 100)}%, reserve {plainDollars(twist.reserveFloorCents)}.
      </p>
    );
  }
  if (layer === "portfolio") {
    return (
      <p>
        Opening books from the fictional scenario. Checking {plainDollars(SITUATION.checkingCents)},
        savings {plainDollars(SITUATION.savingsCents)}, invested{" "}
        {plainDollars(SITUATION.portfolioCents)}. NVIDIA is protected.
      </p>
    );
  }
  if (layer === "tax") {
    const notes = view?.candidates.filter((candidate) => candidate.summary) ?? [];
    if (notes.length === 0) return <p>This response did not include a tax-lot note.</p>;
    return (
      <ul className="space-y-1">
        {notes.map((candidate) => (
          <li key={candidate.id}>
            {candidate.label}: {candidate.summary}
          </li>
        ))}
      </ul>
    );
  }
  const others = view?.candidates.filter((candidate) => !candidate.recommended) ?? [];
  if (others.length === 0) return <p>No other candidate was returned.</p>;
  return (
    <ul className="space-y-1">
      {others.map((candidate) => (
        <li key={candidate.id}>
          {candidate.label} · {candidate.feasible ? "Feasible" : "Not feasible"} ·{" "}
          {candidate.costCents === null ? "Not computed" : plainDollars(candidate.costCents)}
        </li>
      ))}
    </ul>
  );
}
