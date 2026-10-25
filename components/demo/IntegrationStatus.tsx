/**
 * @module
 * Honest provider line. Color repeats the words. "Connected" requires a
 * verified live call, which this fixture screen never has.
 */
import type { ProviderHealth } from "@/lib/contracts";
import { LivePulse } from "@/components/motion";
import { StatusPill, type StatusTone } from "@/components/ui";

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
  const presentation = present(health);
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

function present(health: ProviderHealth): { label: string; tone: StatusTone } {
  if (health.status === "connected" && health.liveCallVerified) {
    return { label: "Connected", tone: "positive" };
  }
  if (health.status === "connected") {
    return { label: "Not verified", tone: "attention" };
  }
  if (health.status === "degraded") {
    return { label: "Degraded", tone: "attention" };
  }
  if (health.status === "failed") {
    return { label: "Unavailable", tone: "danger" };
  }
  return { label: "Not configured", tone: "neutral" };
}
