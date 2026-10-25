/**
 * `GET /api/workspace` copies adapter health. Stored runs are not the source.
 */
import { afterEach, describe, expect, it } from "vitest";
import { workspaceProviderStatuses } from "@/app/api/_lib/providerStatus";
import type { ProviderHealth } from "@/lib/contracts";

const ADAPTER_KEY = "__liquidityAdapters";
const previousMode = process.env.LIQUIDITY_PROVIDER_MODE;

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
  if (previousMode === undefined) delete process.env.LIQUIDITY_PROVIDER_MODE;
  else process.env.LIQUIDITY_PROVIDER_MODE = previousMode;
});

describe("workspaceProviderStatuses", () => {
  it("replaces stored not_configured rows with adapter health", async () => {
    process.env.LIQUIDITY_PROVIDER_MODE = "fixture";
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    const stored: ProviderHealth[] = [
      {
        name: "claude",
        status: "not_configured",
        purpose: "stored claude",
        liveCallVerified: false,
        provenance: "fixture",
      },
      {
        name: "creao",
        status: "not_configured",
        purpose: "stored creao",
        liveCallVerified: false,
        provenance: "fixture",
      },
      {
        name: "nessie",
        status: "not_configured",
        purpose: "stored nessie",
        liveCallVerified: false,
        provenance: "fixture",
      },
    ];
    const rows = await workspaceProviderStatuses(stored);
    expect(rows.map((row) => row.name).sort()).toEqual(
      ["auth0", "claude", "creao", "crs", "fhfa", "market", "nessie"].sort(),
    );
    expect(rows.find((row) => row.name === "claude")?.purpose).not.toBe("stored claude");
    expect(rows.find((row) => row.name === "creao")?.purpose).not.toBe("stored creao");
    expect(rows.find((row) => row.name === "nessie")?.purpose).not.toBe("stored nessie");
    expect(rows.find((row) => row.name === "auth0")?.status).toBe("not_configured");
  });
});
