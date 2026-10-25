/**
 * @module
 * Collapsed record of what the response shows the engine did.
 * Expanding lists the same steps with the figures behind each line.
 * There is no timer and no simulated progress.
 */
"use client";

import { useEffect, useRef } from "react";
import type { ExplainActivityStep } from "@/components/jeronimo/explain/model";

/** Props for `ActivityLog`. */
export interface ActivityLogProps {
  steps: readonly ExplainActivityStep[];
  open: boolean;
  onToggle: (open: boolean) => void;
}

/**
 * Five-or-fewer step log.
 *
 * @param props - Steps derived from the analysis, plus whether the detail is open.
 * @returns The collapsed lines and a button. The detail itself is `ActivityDetail`.
 * Side effects: none beyond `onToggle`.
 */
export function ActivityLog({ steps, open, onToggle }: ActivityLogProps) {
  if (steps.length === 0) return null;
  return (
    <section aria-labelledby="explain-activity-heading" data-testid="explain-activity">
      <h3 id="explain-activity-heading" className="text-sm font-medium text-ink">
        What we did
      </h3>
      <p className="mt-1 text-sm text-muted">From this response, not a simulated run.</p>
      <ol className="mt-2 flex flex-col gap-1.5">
        {steps.map((step) => (
          <li key={step.id} className="grid grid-cols-[0.5rem_minmax(0,1fr)] gap-2">
            <span aria-hidden="true" className="mt-1.5 h-2 w-2 rounded-full bg-forest" />
            <p className="text-sm text-ink">{step.summary}</p>
          </li>
        ))}
      </ol>
      <button
        type="button"
        data-testid="explain-activity-toggle"
        aria-expanded={open}
        aria-controls="explain-activity-detail"
        className="mt-2 text-sm font-medium text-forest"
        onClick={() => onToggle(!open)}
      >
        {open ? "Hide the detail" : "Show the detail"}
      </button>
    </section>
  );
}

/** Props for `ActivityDetail`. */
export interface ActivityDetailProps {
  steps: readonly ExplainActivityStep[];
  onClose: () => void;
}

/**
 * In-place detail for the activity log.
 *
 * @param props - The same steps, with their detail lines, and a close handler.
 * @returns A dialog covering the Explain stage. Escape and the close button dismiss it.
 * Side effects: moves focus to the close button, and returns focus to the toggle on close.
 */
export function ActivityDetail({ steps, onClose }: ActivityDetailProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const toggle = document.querySelector<HTMLButtonElement>(
      "[data-testid=explain-activity-toggle]",
    );
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      toggle?.focus();
    };
  }, [onClose]);

  return (
    <div
      id="explain-activity-detail"
      role="dialog"
      aria-modal="false"
      aria-labelledby="explain-activity-detail-title"
      data-testid="explain-activity-detail"
      className="absolute inset-0 z-10 overflow-y-auto rounded-panel border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="explain-activity-detail-title" className="text-sm font-medium text-ink">
            How this answer was built
          </h3>
          <p className="mt-1 text-sm text-muted">
            Each line is a field on the analysis. Nothing here was delayed to look busy.
          </p>
        </div>
        <button
          ref={closeRef}
          type="button"
          className="shrink-0 text-sm font-medium text-forest"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <ol className="mt-3 grid gap-3 lg:grid-cols-2">
        {steps.map((step) => (
          <li key={step.id}>
            <p className="text-sm font-medium text-ink">{step.title}</p>
            <p className="mt-0.5 text-sm text-muted">{step.summary}</p>
            {step.details.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-0.5">
                {step.details.map((detail, index) => (
                  <li key={`${step.id}-${index}`} className="text-sm text-ink">
                    {detail}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
