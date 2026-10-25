/**
 * @module
 * Honest provider line. Color repeats the words. "Live" requires a verified
 * call. A configured key with no call yet says "Ready" and stays fixture.
 */
import type { ProviderHealth, ProviderName } from "@/lib/contracts";
import { LivePulse } from "@/components/motion";
import { StatusPill, type StatusTone } from "@/components/ui";

/** Providers the demo actually calls. Cut optional rows stay out of this set. */
const DEMO_PROVIDERS = new Set<ProviderName>(["nessie", "claude", "creao", "market"]);

const NAMES: Record<ProviderHealth["name"], string> = {
  nessie: "Nessie",
  claude: "Claude",
  creao: "CREAO",
  crs: "CRS",
  market: "Market prices",
  fhfa: "FHFA",
  auth0: "Auth0",
};

/**
 * One provider row.
 *
 * @param props - A `ProviderHealth` record from the screen model.
 * @returns A status pill plus the adapter's purpose. It does not call the provider.
 * Side effects: none.
 */
export function IntegrationStatus({
  health,
  tone = "inverse",
}: {
  health: ProviderHealth;
  /** `inverse` is the dark sidebar. `ink` is the warm canvas. */
  tone?: "inverse" | "ink";
}) {
  const presentation = integrationBadge(health);
  const nameClass = tone === "inverse" ? "text-sm text-canvas" : "text-sm text-ink";
  const bodyClass =
    tone === "inverse" ? "text-xs leading-snug text-canvas/70" : "text-xs leading-snug text-muted";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <span className={nameClass}>{NAMES[health.name]}</span>
        <LivePulse active={health.provenance === "live" && health.liveCallVerified}>
          <StatusPill label={presentation.label} tone={presentation.tone} />
        </LivePulse>
      </div>
      <p className={bodyClass}>{health.purpose}</p>
      <p className={bodyClass}>Provenance: {health.provenance === "live" ? "live" : "fixture"}</p>
      {health.fallbackReason ? <p className={bodyClass}>{health.fallbackReason}</p> : null}
    </div>
  );
}

/**
 * Badge words for one provider row.
 *
 * @param health - Adapter health. The label is `Live` only when provenance is
 *   `live` and `liveCallVerified` is true.
 * @returns The label and tone. A configured key with no call yet is `Ready`.
 *   A failure is `Degraded` or `Unavailable`. Nothing is thrown.
 * Side effects: none.
 */
export function integrationBadge(health: ProviderHealth): { label: string; tone: StatusTone } {
  if (health.status === "degraded") return { label: "Degraded", tone: "attention" };
  if (health.status === "failed") return { label: "Unavailable", tone: "danger" };
  if (health.status === "connected" && health.liveCallVerified && health.provenance === "live") {
    return { label: "Live", tone: "positive" };
  }
  if (health.status === "connected" && !health.liveCallVerified) {
    return { label: "Ready", tone: "positive" };
  }
  if (health.status === "connected") return { label: "Not verified", tone: "attention" };
  return { label: "Not configured", tone: "neutral" };
}

/**
 * Splits the integrations panel.
 *
 * @param rows - Provider health from the screen model.
 * @returns `used` stays visible. `unused` is CRS, FHFA, Auth0, and any other
 *   provider that is `not_configured` and is not Nessie, Claude, CREAO, or market.
 *   A configured optional provider stays in `used`. Nothing is thrown.
 * Side effects: none.
 */
export function partitionIntegrationProviders(rows: readonly ProviderHealth[]): {
  used: ProviderHealth[];
  unused: ProviderHealth[];
} {
  const used: ProviderHealth[] = [];
  const unused: ProviderHealth[] = [];
  for (const row of rows) {
    if (!DEMO_PROVIDERS.has(row.name) && row.status === "not_configured") unused.push(row);
    else used.push(row);
  }
  return { used, unused };
}

/**
 * Main integrations list plus a closed disclosure for unused providers.
 *
 * @param props - Provider rows and the surface tone.
 * @returns The visible rows. Cut, unconfigured providers sit under
 *   "Not used in this demo", which is closed until opened.
 * Side effects: none.
 */
export function IntegrationPanel({
  providers,
  tone = "inverse",
}: {
  providers: readonly ProviderHealth[];
  tone?: "inverse" | "ink";
}) {
  const { used, unused } = partitionIntegrationProviders(providers);
  const summaryClass =
    tone === "inverse"
      ? "cursor-pointer text-xs text-canvas/60"
      : "cursor-pointer text-xs text-muted";
  return (
    <div className="space-y-3">
      {used.map((health) => (
        <IntegrationStatus key={health.name} health={health} tone={tone} />
      ))}
      {unused.length > 0 ? (
        <details>
          <summary className={summaryClass}>Not used in this demo</summary>
          <div className="mt-3 space-y-3">
            {unused.map((health) => (
              <IntegrationStatus key={health.name} health={health} tone={tone} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
