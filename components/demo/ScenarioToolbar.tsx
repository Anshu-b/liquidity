/**
 * @module
 * Stress-test menu for the presenter.
 */
"use client";

import { useEffect, useRef } from "react";
import type { DemoAction } from "@/components/demo/state/types";
import type { DemoScreenModel } from "@/components/demo/view-model/types";

/**
 * Stress-test dropdown.
 *
 * @param props - Menu items from the screen model, plus open state.
 * @returns A button and a menu. Items dispatch reducer commands.
 * Side effects: a document listener closes the menu on an outside click.
 */
export function ScenarioToolbar({
  model,
  dispatch,
}: {
  model: DemoScreenModel;
  dispatch: (action: DemoAction) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!model.stressMenuOpen) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        dispatch({ type: "close-stress-menu" });
      }
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [model.stressMenuOpen, dispatch]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={model.stressMenuOpen}
        aria-controls="stress-menu"
        onClick={() => dispatch({ type: "toggle-stress-menu" })}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink"
      >
        Stress test
        <span aria-hidden="true" className="text-muted">
          ▾
        </span>
      </button>
      {model.stressMenuOpen ? (
        <div
          id="stress-menu"
          role="menu"
          aria-label="Stress test"
          className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-line bg-surface p-2 shadow-sm"
        >
          <p className="px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            Stress test
          </p>
          {model.stressItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => dispatch({ type: item.action })}
              className="block w-full rounded-xl px-3 py-2 text-left hover:bg-canvas"
            >
              <span className="block text-sm font-medium text-ink">{item.label}</span>
              <span className="mt-0.5 block font-mono text-[11px] text-muted">{item.detail}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
