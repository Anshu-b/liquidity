/**
 * @module
 * Decision-first results for the custom sandbox.
 * Figures come from the view. This file does not compute money.
 */
"use client";

import { costDollars, wholeDollars, type CustomView } from "@/lib/custom/situation";

/**
 * The plan, its cost, the mix, and the paths that lost.
 *
 * @param props.view - Latest engine view. Null while the first plan is in flight or the form is invalid.
 * @param props.pending - True while a request is in flight.
 * @param props.error - A request error, or null.
 * @param props.stress - Whether the 25% drop is on.
 * @param props.onToggleStress - Reruns the engine with or without the drop.
 * @returns The results column.
 * Side effects: none beyond the stress click.
 */
export function SituationResults({
  view,
  pending,
  error,
  stress,
  onToggleStress,
}: {
  view: CustomView | null;
  pending: boolean;
  error: string | null;
  stress: boolean;
  onToggleStress: () => void;
}) {
  return (
    <div data-testid="custom-results" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div data-testid="results-scroll" className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-16">
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
        {!view && pending ? (
          <p className="text-base text-muted" role="status">
            Running the funding engine.
          </p>
        ) : null}
        {!view && !pending && !error ? (
          <p className="text-base text-ink" role="status">
            Fix the fields on the left. The engine has not run.
          </p>
        ) : null}
        {view ? (
          <div key={view.requestId} data-testid="results-body" className="opacity-100">
            <p className="text-sm text-ink">
              {view.personaName} · <span data-testid="scenario-date">{view.asOfLabel}</span> ·
              Fictional sandbox
            </p>
            <h1
              className={`mt-2 font-serif text-3xl leading-tight tracking-tight ${
                !view.idle && !view.feasible ? "text-error" : "text-ink"
              }`}
            >
              {view.headline}
            </h1>
            <p
              className="mt-3 max-w-xl text-base text-ink"
              data-testid="recommendation"
              data-uses-sale={view.usesSale ? "true" : "false"}
              data-uses-borrowing={view.usesBorrowing ? "true" : "false"}
              data-mix-label={view.mixLabel}
              aria-live="polite"
            >
              {view.recommendation}
            </p>
            <p className="mt-2 text-sm text-ink" data-testid="net-worth">
              {view.stressActive ? "Balance sheet after drop" : "Balance sheet today"}{" "}
              {wholeDollars(view.netWorthCents)}
            </p>
            {view.shock ? (
              <p className="mt-3 max-w-xl text-sm text-ink" data-testid="stress-impact">
                {view.shock.note}
              </p>
            ) : null}
            {view.idle ? null : (
              <>
                <CostCard view={view} />
                <LoanMath view={view} />
                <Diagram view={view} />
                <WhyNot view={view} />
              </>
            )}
          </div>
        ) : null}
      </div>
      <footer
        data-testid="results-bar"
        className="flex h-16 shrink-0 items-center gap-4 border-t border-line px-6"
      >
        <button
          type="button"
          data-testid="stress-toggle"
          aria-pressed={stress}
          onClick={onToggleStress}
          className={`shrink-0 rounded-xl px-4 py-2 text-sm font-medium motion-reduce:transition-none ${
            stress ? "bg-forest text-canvas" : "border border-line bg-surface text-ink"
          }`}
        >
          {stress ? "Clear 25% drop" : "Simulate 25% market drop"}
        </button>
        <p className="min-w-0 flex-1 text-sm text-ink" role="status" data-testid="stress-note">
          {view?.shock?.investmentLine ??
            view?.stressNote ??
            "Reruns the plan with investments down 25%."}
        </p>
        <p className="shrink-0 text-sm text-ink">{view?.disclaimer ?? "Nothing moves."}</p>
      </footer>
    </div>
  );
}

function CostCard({ view }: { view: CustomView }) {
  return (
    <div
      className="mt-4 max-w-md rounded-2xl border border-line bg-surface px-4 py-3"
      data-testid="cost-breakdown"
    >
      <p className="text-sm font-medium text-ink">Cost of this plan</p>
      {view.dueLines.map((line, index) => (
        <div key={`${line.label}-${index}`} className="mt-1" data-testid="due-line">
          <p className="flex justify-between gap-4 text-sm">
            <span>{line.label}</span>
            <span>{wholeDollars(line.cents)}</span>
          </p>
          <p className="text-sm text-ink" data-testid="bill-due">
            {line.dueOn}
          </p>
        </div>
      ))}
      {view.addedCosts.length > 0 ? (
        <div
          className="mt-2 border-t border-dashed border-copper pt-2"
          data-testid="added-costs"
          data-cents={view.addedCents ?? 0}
        >
          <p className="text-sm text-copper">Added costs</p>
          {view.addedCosts.map((cost) => (
            <div key={cost.label} className="mt-1">
              <p className="flex justify-between gap-4 text-sm text-copper">
                <span>{cost.label}</span>
                <span>{costDollars(cost.cents)}</span>
              </p>
              {cost.note ? (
                <p className="mt-1 text-sm text-copper" data-testid="yield-note">
                  {cost.note}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {view.feasible && view.totalCents !== null ? (
        <p
          className="mt-2 flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold"
          data-testid="cost-total"
          data-cents={view.totalCents}
        >
          <span>Total cost</span>
          <span>{costDollars(view.totalCents)}</span>
        </p>
      ) : (
        <p
          className="mt-2 flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold text-error"
          data-testid="shortfall"
        >
          <span>Shortfall</span>
          <span>{wholeDollars(view.shortfallCents ?? 0)}</span>
        </p>
      )}
    </div>
  );
}

function LoanMath({ view }: { view: CustomView }) {
  const calculation = view.calculation;
  if (!calculation) return null;
  return (
    <details className="mt-3 max-w-xl" data-testid="loan-calculation">
      <summary className="cursor-pointer text-sm font-medium text-ink">
        How this is calculated
      </summary>
      <div className="mt-2 space-y-2 text-sm text-ink">
        <p data-testid="loan-term">{calculation.term}</p>
        <p data-testid="loan-method">{calculation.methodNote}</p>
        {calculation.draws.map((draw) => (
          <p key={`${draw.label}-${draw.principalCents}`} data-testid="interest-formula">
            {draw.label}: {draw.formula}
          </p>
        ))}
        <p data-testid="repayment-note">{calculation.repayment}</p>
        <p data-testid="interest-window">{calculation.windowNote}</p>
      </div>
    </details>
  );
}

function Diagram({ view }: { view: CustomView }) {
  return (
    <div className="mt-4" data-testid="funding-diagram">
      <p className="text-sm font-medium text-ink">
        {view.feasible ? "How the money would move" : "Closest mix"}
      </p>
      {view.flows.length === 0 ? (
        view.feasible ? null : (
          <p className="mt-2 text-sm text-ink">No mix covers this amount.</p>
        )
      ) : (
        <div className="mt-2 flex items-stretch gap-3">
          <ul className="flex min-w-0 flex-1 flex-col gap-2">
            {view.flows.map((flow) => (
              <li
                key={flow.id}
                className="rounded-2xl border border-line bg-surface px-3 py-2"
                data-testid="flow-node"
              >
                <p className="text-sm text-ink">{flow.label}</p>
                <p className="font-serif text-xl text-ink">{wholeDollars(flow.amountCents)}</p>
                <p className="text-sm text-ink">{flow.date}</p>
                <p className="text-sm text-ink" data-testid="flow-note">
                  {flow.note}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex items-center text-ink" aria-hidden="true" data-testid="funding-line">
            →
          </div>
          <div
            className="flex w-44 shrink-0 flex-col justify-center rounded-2xl bg-ink px-4 py-3 text-canvas"
            data-testid="diagram-target"
            data-cents={view.targetCents}
          >
            <p className="text-sm text-mint" data-testid="diagram-target-label">
              {view.targetLabel}
            </p>
            <p className="font-serif text-2xl">{wholeDollars(view.targetCents)}</p>
          </div>
        </div>
      )}
      {view.timeline.length > 0 ? (
        <ol className="mt-3 flex flex-wrap gap-2" data-testid="funding-timeline">
          {view.timeline.slice(0, 8).map((event) => (
            <li
              key={event.id}
              className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink"
            >
              {event.date} · {event.note} · {event.label} · {wholeDollars(event.amountCents)}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function WhyNot({ view }: { view: CustomView }) {
  return (
    <div className="mt-4">
      {view.alternatives.length > 0 ? (
        <div data-testid="why-not">
          <p className="text-sm font-medium text-ink">Why not</p>
          <ul className="mt-1 space-y-1">
            {view.alternatives.map((row, index) => (
              <li key={`${row.title}-${index}`} className="text-sm text-ink">
                <span className="font-medium">{row.title}.</span> {row.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-ink" data-testid="developer-details">
          Developer details
        </summary>
        <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-canvas p-3 text-sm text-ink">
          {JSON.stringify(view.developer, null, 2)}
        </pre>
      </details>
    </div>
  );
}
