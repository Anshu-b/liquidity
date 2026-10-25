/**
 * @module
 * Stage rail for the Jeronimo story. Selecting a stage does not invent a result.
 */
"use client";

import { STAGE_LABEL, STAGES, type StageId } from "@/components/jeronimo/state/model";

/**
 * Six stage buttons.
 *
 * @param props - The current stage and a setter.
 * @returns A tablist. The selected tab is `aria-selected`.
 * Side effects: none beyond `onSelect`.
 */
export function StageRail({
  stage,
  onSelect,
}: {
  stage: StageId;
  onSelect: (stage: StageId) => void;
}) {
  return (
    <div role="tablist" aria-label="Story stages" className="flex flex-wrap gap-1">
      {STAGES.map((id) => {
        const selected = id === stage;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`stage-${id}`}
            onClick={() => onSelect(id)}
            className={`rounded-full px-2.5 py-1 text-xs ${selected ? "bg-ink text-canvas" : "text-muted hover:bg-surface"}`}
          >
            {STAGE_LABEL[id]}
          </button>
        );
      })}
    </div>
  );
}
