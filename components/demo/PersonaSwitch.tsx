/**
 * @module
 * Scenario A / Scenario B. Only Alex Morgan and Jordan Lee.
 */
import type { DemoPersonaId } from "@/lib/contracts";

/**
 * Two-segment persona control.
 *
 * @param props - Active id and a setter. The setter receives a demo persona id.
 * @returns A radiogroup. It does not read a query string.
 * Side effects: none beyond the click handler.
 */
export function PersonaSwitch({
  personaId,
  onSelect,
}: {
  personaId: DemoPersonaId;
  onSelect: (personaId: DemoPersonaId) => void;
}) {
  const options: { id: DemoPersonaId; label: string }[] = [
    { id: "alex", label: "Scenario A" },
    { id: "jordan", label: "Scenario B" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Demo scenario"
      className="inline-flex rounded-full border border-line bg-surface p-1"
    >
      {options.map((option) => {
        const selected = option.id === personaId;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onSelect(option.id)}
            className={`rounded-full px-3 py-1.5 text-sm ${selected ? "bg-ink text-canvas" : "text-ink hover:bg-canvas"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
