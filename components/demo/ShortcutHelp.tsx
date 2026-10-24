/**
 * @module
 * Presenter shortcut card.
 */
"use client";

import { useEffect, useRef } from "react";
import type { DemoAction } from "@/components/demo/state/types";

const SHORTCUTS = [
  ["1", "Autopilot"],
  ["2", "Capital Studio"],
  ["3", "Activity"],
  ["4", "Ask"],
  ["A", "Scenario A · Alex"],
  ["B", "Scenario B · Jordan"],
  ["D", "Delay paycheck 8 days"],
  ["E", "Unexpected expense"],
  ["T", "Reject transfer"],
  ["R", "Reset profile"],
  ["P", "Open or close approval"],
  ["?", "This card"],
  ["]", "Show or hide presenter steps"],
  ["→", "Next presenter step"],
  ["←", "Previous presenter step"],
  ["Esc", "Close overlays"],
] as const;

/**
 * Keyboard help dialog.
 *
 * @param props - Open flag and dispatcher.
 * @returns Nothing when closed.
 * Side effects: focuses the close control while open.
 */
export function ShortcutHelp({
  open,
  dispatch,
}: {
  open: boolean;
  dispatch: (action: DemoAction) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
    }
  }, [open]);
  if (!open) {
    return null;
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6"
      >
        <h2 id="shortcut-title" className="text-xl font-semibold text-ink">
          Presenter shortcuts
        </h2>
        <p className="mt-2 text-sm text-muted">
          Keys are ignored while a field is focused. Arrow keys move the presenter when it is on.
          Press ] to show or hide it. Open /demo?presenter=1 to start on step 1.
        </p>
        <ul className="mt-4 divide-y divide-line">
          {SHORTCUTS.map(([key, label]) => (
            <li key={key} className="flex items-center justify-between gap-4 py-2 text-sm">
              <span>{label}</span>
              <kbd className="rounded-md border border-line bg-canvas px-2 py-0.5 font-mono text-xs">
                {key}
              </kbd>
            </li>
          ))}
        </ul>
        <button
          ref={closeRef}
          type="button"
          onClick={() => dispatch({ type: "toggle-help" })}
          className="mt-4 rounded-xl border border-line px-3 py-2 text-sm"
        >
          Close
        </button>
      </div>
    </div>
  );
}
