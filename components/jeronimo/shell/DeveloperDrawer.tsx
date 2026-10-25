/**
 * @module
 * Layer 3. Recorded agent rows, the raw analysis, and provider status.
 * A missing status stays "Not configured" or "not in the response". Nothing is marked live
 * unless the status payload says the provenance is live.
 */
"use client";

import { useEffect, useState } from "react";
import { fetchProviderStatus } from "@/lib/api/client";
import type { ProviderStatusRow } from "@/lib/contracts";
import { nextReplayIndex, visibleReplayEvents } from "@/components/demo/activity/replay";
import { ExtensionConnect } from "@/components/demo/ExtensionConnect";
import type { AgentView, RecommendationView } from "@/components/jeronimo/state/model";

const NAMES: Record<string, string> = {
  claude: "Claude",
  creao: "CREAO",
  nessie: "Nessie",
  market: "Alpaca",
};

/**
 * Developer details drawer.
 *
 * @param props - The current view and a close handler.
 * @returns The drawer. Provider rows load when it opens.
 * Side effects: `GET /api/providers/status` once per open.
 */
export function DeveloperDrawer({
  view,
  onClose,
}: {
  view: RecommendationView | null;
  onClose: () => void;
}) {
  const [providers, setProviders] = useState<ProviderStatusRow[] | null>(null);
  const [providerError, setProviderError] = useState<string | null>(null);
  const [replay, setReplay] = useState(-1);
  const agents = view?.agents ?? [];

  useEffect(() => {
    let cancelled = false;
    fetchProviderStatus()
      .then((body) => {
        if (!cancelled) setProviders(body.providers);
      })
      .catch(() => {
        if (!cancelled) setProviderError("Provider status is not available.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = visibleReplayEvents(agents, replay);

  return (
    <aside
      data-testid="developer-drawer"
      className="absolute inset-y-0 right-0 z-10 flex w-[380px] max-w-full flex-col overflow-y-auto border-l border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">Developer details</h2>
        <button type="button" className="text-xs text-muted" onClick={onClose}>
          Close
        </button>
      </div>

      <section className="mt-4" aria-label="Chrome extension">
        <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Chrome extension</h3>
        <div className="mt-2">
          <ExtensionConnect />
        </div>
      </section>

      <section className="mt-4">
        <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Agent activity</h3>
        {agents.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No recorded agent events on this analysis.</p>
        ) : (
          <>
            <button
              type="button"
              className="mt-2 text-sm text-forest"
              onClick={() => setReplay((index) => nextReplayIndex(agents.length, index))}
            >
              Next recorded event
            </button>
            <ol className="mt-2 space-y-2">
              {shown.map((agent) => (
                <li key={`${agent.name}-${agent.status}`} className="text-sm text-ink">
                  {agent.name} · {agentLabel(agent)}
                  {agent.detail ? (
                    <span className="block text-xs text-muted">{agent.detail}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section className="mt-4">
        <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Provenance</h3>
        <p className="mt-1 text-sm text-ink">
          {view?.provenance ?? "The engine response did not include a provenance sentence."}
        </p>
      </section>

      <section className="mt-4" data-testid="integration-list">
        <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Integrations</h3>
        {providerError ? <p className="mt-1 text-sm text-error">{providerError}</p> : null}
        {providers ? (
          <ul className="mt-2 space-y-2">
            {providers
              .filter((row) => row.name in NAMES)
              .map((row) => (
                <li key={row.name} className="text-sm text-ink">
                  <span className="font-medium">{NAMES[row.name]}</span> · {connectionLabel(row)}
                  <span className="block text-xs text-muted">{row.purpose}</span>
                </li>
              ))}
            <li className="text-sm text-muted">Convex is not in the provider status response.</li>
          </ul>
        ) : providerError ? null : (
          <p className="mt-1 text-sm text-muted">Reading provider status.</p>
        )}
      </section>

      <section className="mt-4">
        <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Raw engine output</h3>
        {view ? (
          <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-canvas p-3 font-mono text-[11px] leading-relaxed text-ink">
            {JSON.stringify(view.raw, null, 2)}
          </pre>
        ) : (
          <p className="mt-1 text-sm text-muted">No analysis has been applied.</p>
        )}
      </section>
    </aside>
  );
}

function agentLabel(agent: AgentView): string {
  if (agent.status === "complete") return "Complete";
  if (agent.status === "pending") return "Pending";
  if (agent.status === "not_configured") return "Not configured";
  return "Failed";
}

/**
 * @param row - One provider status row. Provenance is shown beside the status word.
 * @returns A label. `Live` is not used. A live provenance is the word `live`.
 * Side effects: none.
 */
function connectionLabel(row: ProviderStatusRow): string {
  const word =
    row.status === "not_configured"
      ? "Not configured"
      : row.status === "connected"
        ? "Connected"
        : row.status === "degraded"
          ? "Degraded"
          : row.status === "failed"
            ? "Unavailable"
            : row.status;
  return row.provenance ? `${word} · ${row.provenance}` : word;
}
