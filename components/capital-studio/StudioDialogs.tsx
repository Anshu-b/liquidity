/**
 * @module
 * Overlays for one funding source and for the rest of the studio detail.
 */
"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

const CLOSE_CLASS =
  "inline-flex items-center justify-center rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-mint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function onDialogKeyDown(event: KeyboardEvent<HTMLDivElement>, onClose: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    onClose();
    return;
  }
  if (event.key !== "Tab") return;
  const root = event.currentTarget;
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (node) => !node.hasAttribute("disabled"),
  );
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !root.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}
import { usd } from "@/components/capital-studio/money";
import type { StudioSource, StudioStrategy, StudioView } from "@/lib/demo/capitalStudio/types";

/**
 * Source detail. Tax, settlement, and risks for one proposed slice.
 *
 * @param props - The slice and a close handler. `source` null renders nothing.
 * @returns A dialog. Escape closes it. It does not execute the slice.
 * Side effects: moves focus to the close control while open.
 */
export function SourceDialog({
  source,
  onClose,
}: {
  source: StudioSource | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (source) closeRef.current?.focus();
  }, [source]);
  if (!source) return null;
  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center bg-ink/30 p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-title"
        className="w-full max-w-lg rounded-3xl border border-line bg-surface p-5 text-ink"
        onKeyDown={(event) => onDialogKeyDown(event, onClose)}
      >
        <p className="text-sm font-medium uppercase tracking-wide text-muted">
          Proposed, not executed
        </p>
        <h2 id="source-title" className="mt-1 font-serif text-2xl font-semibold">
          {source.label}
        </h2>
        <p className="mt-1 font-mono text-lg tabular-nums">{usd(source.amountCents)}</p>
        <h3 className="mt-4 text-base font-semibold">Tax</h3>
        <p className="mt-1 text-sm leading-snug">
          {source.taxCents === null
            ? "This slice is not a sale, so it has no illustrative tax."
            : `Illustrative tax on this slice is ${usd(source.taxCents)}. It is already inside the strategy cost, not a second charge.`}
          {source.gainCents !== null
            ? ` The modeled gain on this slice is ${usd(source.gainCents)}.`
            : ""}
        </p>
        <h3 className="mt-4 text-base font-semibold">When the cash would arrive</h3>
        <p className="mt-1 text-sm leading-snug">{source.settlement}</p>
        <h3 className="mt-4 text-base font-semibold">Risks</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-snug">
          {source.risks.map((risk) => (
            <li key={risk}>{risk}</li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end">
          <button ref={closeRef} type="button" className={CLOSE_CLASS} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Rankings, lots, borrowing, property, and provenance.
 *
 * @param props - The studio view, the strategy on screen, optional extra panels, and close.
 * @returns A scrolling dialog over a fixed screen. The main studio itself does not scroll.
 * Side effects: moves focus to the close control while open.
 */
export function DetailsDialog({
  studio,
  strategy,
  extra,
  onClose,
}: {
  studio: StudioView;
  strategy: StudioStrategy | null;
  extra?: ReactNode;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  const sold = new Map((strategy?.sources ?? []).map((source) => [source.sourceId, source]));
  return (
    <div className="absolute inset-0 z-10 flex justify-end bg-ink/30" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="details-title"
        className="h-full w-full max-w-xl overflow-y-auto border-l border-line bg-surface p-6 text-ink"
        onKeyDown={(event) => onDialogKeyDown(event, onClose)}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="details-title" className="font-serif text-2xl font-semibold">
            How this was priced
          </h2>
          <button ref={closeRef} type="button" className={CLOSE_CLASS} onClick={onClose}>
            Close
          </button>
        </div>
        <p className="mt-2 text-sm leading-snug">{studio.proposedNote}</p>
        {studio.stress.active ? (
          <p className="mt-3 text-sm leading-snug" data-testid="stress-reading">
            {studio.stress.outcome === "reranked"
              ? "Reranked. The engine chose a different mix under the drop."
              : "Informational. This is the same recommendation with stressed prices."}{" "}
            {studio.stress.note}
          </p>
        ) : (
          <p className="mt-3 text-sm leading-snug">{studio.stress.note}</p>
        )}
        {studio.protection.message ? (
          <p className="mt-3 text-sm leading-snug">{studio.protection.message}</p>
        ) : null}

        <h3 className="mt-6 text-base font-semibold">Every mix the engine compared</h3>
        <ul className="mt-2 space-y-2">
          {studio.strategies.map((row) => (
            <li key={row.id} className="rounded-2xl border border-line px-3 py-2">
              <p className="text-sm font-medium">
                {row.recommended ? "Recommended · " : ""}
                {row.title}
              </p>
              <p className="text-sm tabular-nums">
                {row.funded && row.costCents !== null
                  ? usd(row.costCents)
                  : "Does not fund the goal"}
                {row.unchangedUnderStress ? " · unchanged mix" : ""}
                {row.riskierUnderStress ? " · riskier under the drop" : ""}
              </p>
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-base font-semibold">Tax lots</h3>
        <p className="mt-1 text-sm leading-snug">
          Position and basis are the scenario book. Tax appears only for lots this proposal sells.
          Illustrative federal estimate, not tax advice.
        </p>
        <ul className="mt-2 space-y-2">
          {studio.lots.map((lot) => {
            const slice = sold.get(lot.lotId);
            return (
              <li key={lot.lotId} className="rounded-2xl border border-line px-3 py-2 text-sm">
                <p className="font-medium">{lot.symbol}</p>
                <p>
                  Position {usd(lot.positionCents)} · basis {usd(lot.basisCents)}
                </p>
                <p>
                  {slice
                    ? `This proposal sells ${usd(slice.amountCents)}.${
                        slice.taxCents !== null ? ` Illustrative tax ${usd(slice.taxCents)}.` : ""
                      }`
                    : "Not sold in the mix on screen."}
                </p>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-6 text-base font-semibold">Borrowing assumptions</h3>
        <p className="mt-1 text-sm leading-snug">{studio.borrowingNote}</p>
        <p className="mt-2 text-sm leading-snug">
          Pledged stocks {usd(studio.stress.securitiesBeforeCents)} today,{" "}
          {usd(studio.stress.securitiesAfterCents)} after a 25% drop. Borrowing room{" "}
          {usd(studio.stress.capacityBeforeCents)} today, {usd(studio.stress.capacityAfterCents)}{" "}
          after that drop.
        </p>

        <h3 className="mt-6 text-base font-semibold">Concentration</h3>
        <p className="mt-1 text-sm leading-snug">{studio.concentrationNote}</p>
        <p className="mt-2 text-sm leading-snug">{studio.volatilityNote}</p>

        <h3 className="mt-6 text-base font-semibold">Property</h3>
        <p className="mt-1 text-sm leading-snug">
          {studio.property.valueCents !== null
            ? `Estimated value ${usd(studio.property.valueCents)}.`
            : "No property value."}{" "}
          {studio.property.equityCents !== null
            ? `Equity ${usd(studio.property.equityCents)}.`
            : ""}{" "}
          {studio.property.note}
        </p>

        <h3 className="mt-6 text-base font-semibold">Not used</h3>
        <ul className="mt-2 space-y-2">
          {studio.rejected.map((row) => (
            <li key={row.id} className="text-sm leading-snug">
              <span className="font-medium">{row.label}.</span> {row.reason}
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-base font-semibold">Where the numbers come from</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-snug">
          {studio.provenance.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {extra ? <div className="mt-6 border-t border-line pt-4">{extra}</div> : null}
      </div>
    </div>
  );
}
