/**
 * @module
 * Provider health for `GET /api/providers/status`.
 * Each adapter reports its own provenance. Cut adapters stay `not_configured`.
 */
import type { ProviderHealth } from "@/lib/contracts";
import { providerHealthSchema } from "@/lib/contracts";
import { isAuth0Configured } from "@/lib/auth/auth0";
import { getAdapters } from "@/app/api/_lib/adapters";
import { createAlpacaMarketAdapter } from "@/lib/providers";

const MARKET_PURPOSE = "Read-only Alpaca daily bars. No order is placed.";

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
    alpacaMarketHealth(),
    adapters.fhfa.healthCheck(),
  ]);
  return [...rows, auth0Health()];
}

/**
 * Maps the Alpaca gate onto the `market` row.
 *
 * The cut `MarketPricesAdapter` never reads `LIQUIDITY_ENABLE_LIVE_MARKET_DATA`.
 * This row does. `live` is set only after a daily bar was stored in this process.
 *
 * @returns Provider health named `market`. A closed gate is `not_configured`
 *   with provenance `fixture`. An open gate with no successful read is
 *   `connected` and still `fixture`.
 * Side effects: none. Alpaca `healthCheck` does not call the network.
 */
async function alpacaMarketHealth(): Promise<ProviderHealth> {
  const report = await createAlpacaMarketAdapter().healthCheck();
  return {
    name: "market",
    status: report.status,
    purpose: MARKET_PURPOSE,
    liveCallVerified: report.liveCallVerified,
    provenance: report.provenance,
    ...(report.fallbackReason ? { fallbackReason: report.fallbackReason } : {}),
  };
}

/**
 * Promotes Claude when this process has the key and a stored run already completed.
 *
 * @param rows - Adapter health. A missing key stays `not_configured`.
 * @param stored - Session rows derived from provider runs. Only a completed
 *   Claude run with `lastVerifiedAt` counts.
 * @returns The same rows. Claude's provenance becomes `live` only when `stored`
 *   recorded a completed call. A degraded or unconfigured adapter row is unchanged.
 *   This does not invent a timestamp.
 * Side effects: none.
 */
export function applyStoredClaudeVerification(
  rows: readonly ProviderHealth[],
  stored: readonly ProviderHealth[],
): ProviderHealth[] {
  const prior = stored.find((row) => row.name === "claude");
  return rows.map((row) => {
    if (row.name !== "claude") return row;
    if (row.status !== "connected" || row.liveCallVerified || row.provenance === "live") return row;
    if (!prior?.liveCallVerified || !prior.lastVerifiedAt) return row;
    return {
      name: row.name,
      status: row.status,
      purpose: row.purpose,
      provenance: "live",
      liveCallVerified: true,
      lastVerifiedAt: prior.lastVerifiedAt,
    };
  });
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
    return applyStoredClaudeVerification(rows, stored).map((row) =>
      providerHealthSchema.parse(row),
    );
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
