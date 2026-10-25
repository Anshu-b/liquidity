/**
 * @module
 * Provider health for `GET /api/providers/status`.
 * Each adapter reports its own provenance. Cut adapters stay `not_configured`.
 */
import type { ProviderHealth } from "@/lib/contracts";
import { providerHealthSchema } from "@/lib/contracts";
import { isAuth0Configured } from "@/lib/auth/auth0";
import { getAdapters } from "@/app/api/_lib/adapters";

/**
 * Reads health from every adapter.
 *
 * @returns One row per provider, including Auth0. `connected` is copied from the
 *   adapter and is not invented here. Claude's check does not spend a model call.
 * Side effects: health checks. A missing key does not open a socket.
 */
export async function readAdapterHealth(): Promise<ProviderHealth[]> {
  const adapters = getAdapters();
  const rows = await Promise.all([
    adapters.claude.healthCheck(),
    adapters.creao.healthCheck(),
    adapters.nessie.healthCheck(),
    adapters.crs.healthCheck(),
    adapters.market.healthCheck(),
    adapters.fhfa.healthCheck(),
  ]);
  return [...rows, auth0Health()];
}

/**
 * Provider rows for `GET /api/workspace`.
 *
 * The Convex snapshot derives status from stored runs, which stay
 * `not_configured` until a run is written. This copies the same health checks
 * as `GET /api/providers/status`.
 *
 * @param stored - Snapshot rows used when a health check throws.
 * @returns One `ProviderHealth` per adapter, including Auth0. `connected` is
 *   copied from the adapter. A thrown check returns `stored` so the workspace
 *   still loads.
 * Side effects: the same health checks as `readAdapterHealth`.
 */
export async function workspaceProviderStatuses(
  stored: ProviderHealth[],
): Promise<ProviderHealth[]> {
  try {
    const rows = await readAdapterHealth();
    return rows.map((row) => providerHealthSchema.parse(row));
  } catch {
    return stored;
  }
}

function auth0Health(): ProviderHealth {
  const configured = isAuth0Configured();
  return {
    name: "auth0",
    status: "not_configured",
    purpose: "Optional login. The demo does not require it.",
    liveCallVerified: false,
    provenance: "fixture",
    fallbackReason: configured
      ? "Auth0 variables are set. No login call has been made."
      : "Auth0 is not configured.",
  };
}
