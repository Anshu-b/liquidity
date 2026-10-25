/**
 * Integrations panel grouping and badge words.
 * A fixture is never labeled live.
 */
import { describe, expect, it } from "vitest";
import {
  integrationBadge,
  partitionIntegrationProviders,
} from "@/components/demo/IntegrationStatus";
import type { ProviderHealth } from "@/lib/contracts";

function row(
  partial: Pick<ProviderHealth, "name" | "status"> & Partial<ProviderHealth>,
): ProviderHealth {
  return {
    purpose: "Test row.",
    liveCallVerified: false,
    provenance: "fixture",
    ...partial,
  };
}

describe("partitionIntegrationProviders", () => {
  it("hides cut optional providers and keeps the demo rows", () => {
    const groups = partitionIntegrationProviders([
      row({ name: "nessie", status: "not_configured" }),
      row({ name: "claude", status: "connected", provenance: "fixture" }),
      row({ name: "creao", status: "connected", liveCallVerified: true, provenance: "live" }),
      row({ name: "market", status: "not_configured" }),
      row({ name: "crs", status: "not_configured" }),
      row({ name: "fhfa", status: "not_configured" }),
      row({ name: "auth0", status: "not_configured" }),
    ]);
    expect(groups.used.map((provider) => provider.name)).toEqual([
      "nessie",
      "claude",
      "creao",
      "market",
    ]);
    expect(groups.unused.map((provider) => provider.name)).toEqual(["crs", "fhfa", "auth0"]);
  });
});

describe("integrationBadge", () => {
  it("says Ready before a call, Live only after one, and Degraded on failure", () => {
    expect(
      integrationBadge(
        row({
          name: "claude",
          status: "connected",
          liveCallVerified: false,
          provenance: "fixture",
        }),
      ),
    ).toEqual({ label: "Ready", tone: "positive" });
    expect(
      integrationBadge(
        row({
          name: "claude",
          status: "connected",
          liveCallVerified: true,
          provenance: "live",
        }),
      ),
    ).toEqual({ label: "Live", tone: "positive" });
    expect(
      integrationBadge(
        row({
          name: "claude",
          status: "connected",
          liveCallVerified: true,
          provenance: "fixture",
        }),
      ),
    ).toEqual({ label: "Not verified", tone: "attention" });
    expect(integrationBadge(row({ name: "market", status: "degraded" }))).toEqual({
      label: "Degraded",
      tone: "attention",
    });
    expect(integrationBadge(row({ name: "market", status: "not_configured" }))).toEqual({
      label: "Not configured",
      tone: "neutral",
    });
  });
});
