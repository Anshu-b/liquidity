/**
 * @module
 * Tiny step indicator for the judge path.
 */
"use client";

import { PRESENTER_STEPS } from "@/components/demo/presenter/script";

/**
 * On-screen presenter controls.
 *
 * @param props - Current step index and the handlers. The index is 0-based.
 * @returns A fixed bar. It does not compute money.
 * Side effects: none beyond the button handlers.
 */
export function PresenterRail({
  step,
  onNext,
  onBack,
  onClose,
}: {
  step: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const current = PRESENTER_STEPS[step] ?? PRESENTER_STEPS[0];
  if (!current) return null;
  const atStart = step <= 0;
  const atEnd = step >= PRESENTER_STEPS.length - 1;
  return (
    <div
      className="fixed bottom-4 left-1/2 z-50 w-[min(40rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-line bg-surface/95 px-3 py-2 shadow-sm backdrop-blur"
      data-testid="presenter-rail"
      role="region"
      aria-label="Presenter steps"
    >
      <div className="flex items-center gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          Step {step + 1} / {PRESENTER_STEPS.length}
        </p>
        <p
          className="min-w-0 flex-1 truncate text-sm font-medium text-ink"
          data-testid="presenter-step"
        >
          {current.title}
        </p>
        <button
          type="button"
          className="rounded-full border border-line px-2 py-1 text-xs text-muted"
          onClick={onClose}
        >
          Exit
        </button>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted">{current.hint}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          className="rounded-full border border-line px-3 py-1 text-sm disabled:opacity-40"
          onClick={onBack}
          disabled={atStart}
        >
          Previous step
        </button>
        <p className="font-mono text-[10px] text-muted">← →</p>
        <button
          type="button"
          className="rounded-full bg-ink px-3 py-1 text-sm text-canvas disabled:opacity-40"
          onClick={onNext}
          disabled={atEnd}
        >
          Next step
        </button>
      </div>
    </div>
  );
}
