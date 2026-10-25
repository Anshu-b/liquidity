/**
 * @module
 * Demo chrome. Sidebar on a wide screen, scrolling tabs on a narrow one.
 */
import { Logo } from "@/components/brand/Logo";
import { ExtensionConnect } from "@/components/demo/ExtensionConnect";
import { IntegrationStatus } from "@/components/demo/IntegrationStatus";
import { PersonaSwitch } from "@/components/demo/PersonaSwitch";
import { ScenarioToolbar } from "@/components/demo/ScenarioToolbar";
import type { ReactNode } from "react";
import type { DemoAction, DemoSection } from "@/components/demo/state/types";
import type { DemoScreenModel } from "@/components/demo/view-model/types";
import type { ProviderHealth } from "@/lib/contracts";

const NAV: { id: DemoSection; label: string; countKey: keyof DemoScreenModel["navCounts"] }[] = [
  { id: "autopilot", label: "Autopilot", countKey: "autopilot" },
  { id: "capital", label: "Capital Studio", countKey: "capital" },
  { id: "activity", label: "Activity", countKey: "activity" },
  { id: "ask", label: "Ask", countKey: "ask" },
];

/**
 * App shell around the active section.
 *
 * @param props - Screen model, dispatcher, and the section body.
 * @returns Sidebar, top bar, and content.
 * Side effects: none beyond the handlers inside children.
 */
export function DemoShell({
  model,
  dispatch,
  children,
}: {
  model: DemoScreenModel;
  dispatch: (action: DemoAction) => void;
  children: ReactNode;
}) {
  return (
    <div
      className="flex min-h-[calc(100dvh-4.75rem)] flex-col bg-canvas lg:flex-row"
      data-screen="demo"
    >
      <aside className="sticky top-0 hidden max-h-[calc(100dvh-4.75rem)] w-[240px] shrink-0 flex-col overflow-y-auto bg-ink text-canvas lg:flex">
        <div className="px-5 py-5">
          <Logo tone="inverse" />
        </div>
        <div className="px-5 pb-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-canvas/60">
            Persona
          </p>
          <p className="mt-1 text-sm font-medium">{model.displayName}</p>
          <p className="text-xs text-canvas/70">{model.scenarioLabel} · fictional demo</p>
        </div>
        <nav aria-label="Demo sections" className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map((item) => (
            <SectionButton
              key={item.id}
              label={item.label}
              count={model.navCounts[item.countKey]}
              current={model.section === item.id}
              onClick={() => dispatch({ type: "set-section", section: item.id })}
              inverse
            />
          ))}
        </nav>
        <div className="space-y-3 border-t border-white/10 px-5 py-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-canvas/60">
            Integrations
          </p>
          {model.providers.map((health) => (
            <IntegrationStatus key={health.name} health={health} />
          ))}
          <p className="pt-2 text-xs leading-relaxed text-canvas/70">
            Fictional demo · sandbox only. No real money moves.
          </p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex gap-2 overflow-x-auto border-b border-line bg-ink px-3 py-2 lg:hidden">
          {NAV.map((item) => (
            <SectionButton
              key={item.id}
              label={item.label}
              count={model.navCounts[item.countKey]}
              current={model.section === item.id}
              onClick={() => dispatch({ type: "set-section", section: item.id })}
              inverse
            />
          ))}
        </div>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-ink">
              {NAV.find((item) => item.id === model.section)?.label}
            </h1>
            <p className="text-sm text-muted">
              {model.displayName} · as of {model.asOfLabel} · horizon {model.horizonLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink">
              Fictional scenario
            </span>
            <span
              className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink"
              data-testid="provenance-chip"
            >
              {provenanceLabel(model.providers)}
            </span>
            <ExtensionConnect />
            <PersonaSwitch
              personaId={model.personaId}
              onSelect={(personaId) => dispatch({ type: "set-persona", personaId })}
            />
            <ScenarioToolbar model={model} dispatch={dispatch} />
            <button
              type="button"
              aria-label="Presenter shortcuts"
              onClick={() => dispatch({ type: "toggle-help" })}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm"
            >
              ?
            </button>
          </div>
        </header>
        <p className="border-b border-line px-4 py-2 text-xs text-muted sm:px-6">
          {model.sourceLabel}
        </p>
        {model.statusNote ? (
          <p
            className="border-b border-line bg-mint/40 px-4 py-2 text-sm text-ink sm:px-6"
            role="status"
            data-testid="demo-status"
          >
            {model.statusNote}
          </p>
        ) : null}
        <ul className="grid gap-3 border-b border-line px-4 py-3 lg:hidden">
          {model.providers.map((health) => (
            <li key={health.name}>
              <IntegrationStatus health={health} tone="ink" />
            </li>
          ))}
        </ul>
        <div className="demo-stage flex-1 px-4 py-5 pb-28 sm:px-6 lg:px-8">{children}</div>
      </div>
    </div>
  );
}

function provenanceLabel(providers: ProviderHealth[]): string {
  const live = providers.filter((row) => row.provenance === "live").length;
  if (providers.length === 0 || live === 0) return "Provenance: fixture";
  if (live === providers.length) return "Provenance: live";
  return "Provenance: mixed";
}

function SectionButton({
  label,
  count,
  current,
  onClick,
  inverse,
}: {
  label: string;
  count: number;
  current: boolean;
  onClick: () => void;
  inverse: boolean;
}) {
  const active = inverse ? "bg-white/10 text-canvas" : "bg-mint text-ink";
  const idle = inverse ? "text-canvas/80 hover:bg-white/5" : "text-ink hover:bg-canvas";
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm ${current ? active : idle}`}
    >
      <span>{label}</span>
      {count > 0 ? (
        <span className="font-mono text-[11px] tabular-nums text-mint">{count}</span>
      ) : null}
    </button>
  );
}
