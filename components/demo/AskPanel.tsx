/**
 * @module
 * Constrained prompts. Answers quote fixture evidence. They are not Claude.
 */
import { Button } from "@/components/ui";
import { panelClass, eyebrowClass } from "@/components/demo/chrome";
import type { DemoAction } from "@/components/demo/state/types";
import type { AskModel } from "@/components/demo/view-model/types";

/**
 * Ask Liquidity.
 *
 * @param props - Prompts, the selected answer, and a dispatcher.
 * @returns Prompt buttons and, once one is chosen, a quoted answer.
 * Side effects: none beyond the click handler.
 */
export function AskPanel({
  ask,
  dispatch,
}: {
  ask: AskModel;
  dispatch: (action: DemoAction) => void;
}) {
  return (
    <section
      className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
      aria-labelledby="ask-heading"
    >
      <div className={`${panelClass} p-5`}>
        <p className={eyebrowClass}>Ask</p>
        <h2 id="ask-heading" className="mt-2 text-2xl font-semibold tracking-tight text-ink">
          Ask with the plan in view.
        </h2>
        <p className="mt-2 text-sm text-muted">
          Three prompts. A recalculation still goes through the stress controls and the approval
          gateway. Nothing here calls a model.
        </p>
        <ul className="mt-4 space-y-2">
          {ask.prompts.map((prompt) => (
            <li key={prompt.id}>
              <button
                type="button"
                onClick={() => dispatch({ type: "ask", promptId: prompt.id })}
                aria-pressed={ask.selectedId === prompt.id}
                className={`w-full rounded-xl border px-3 py-3 text-left text-sm ${
                  ask.selectedId === prompt.id
                    ? "border-forest bg-mint/40"
                    : "border-line bg-surface hover:bg-canvas"
                }`}
              >
                {prompt.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${panelClass} p-5`} aria-live="polite">
        {ask.answerTitle ? (
          <>
            <p className={eyebrowClass}>Deterministic quotation</p>
            <h3 className="mt-2 text-xl font-semibold tracking-tight text-ink">
              {ask.answerTitle}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-ink">{ask.answerBody}</p>
            <ul className="mt-4 space-y-1">
              {ask.evidence.map((item) => (
                <li key={item} className="font-mono text-xs text-muted">
                  evidence {item}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className={eyebrowClass}>Waiting</p>
            <h3 className="mt-2 text-xl font-semibold tracking-tight text-ink">Pick a prompt.</h3>
            <p className="mt-3 text-sm text-muted">
              The answer will cite plan and assumption ids from this fixture. It will not invent a
              balance.
            </p>
          </>
        )}
        <p className="mt-6 border-t border-line pt-4 text-sm text-muted">{ask.disclaimer}</p>
        <div className="mt-4">
          <Button
            variant="secondary"
            onClick={() => dispatch({ type: "set-section", section: "autopilot" })}
          >
            Back to the plan
          </Button>
        </div>
      </div>
    </section>
  );
}
