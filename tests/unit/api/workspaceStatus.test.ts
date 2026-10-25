/**
 * `GET /api/workspace` copies adapter health. Stored runs are not the source.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  applyStoredClaudeVerification,
  readAdapterHealth,
  workspaceProviderStatuses,
} from "@/app/api/_lib/providerStatus";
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

  it("keeps a stored Claude completion when the key is set and this process has not called", () => {
    const verifiedAt = "2026-10-24T12:00:00.000Z";
    const rows = applyStoredClaudeVerification(
      [
        {
          name: "claude",
          status: "connected",
          purpose: "Explains a stored plan. Cannot approve, execute, or change a balance.",
          liveCallVerified: false,
          provenance: "fixture",
          fallbackReason: "API key configured; verified on first explanation",
        },
      ],
      [
        {
          name: "claude",
          status: "connected",
          purpose: "stored claude",
          liveCallVerified: true,
          lastVerifiedAt: verifiedAt,
        },
      ],
    );
    expect(rows[0]).toMatchObject({
      purpose: "Explains a stored plan. Cannot approve, execute, or change a balance.",
      provenance: "live",
      liveCallVerified: true,
      lastVerifiedAt: verifiedAt,
    });
    expect(rows[0]?.fallbackReason).toBeUndefined();
  });

  it("does not invent a Claude call when the key is missing or the stored run is unverified", () => {
    const missingKey: ProviderHealth = {
      name: "claude",
      status: "not_configured",
      purpose: "Explains a stored plan.",
      liveCallVerified: false,
      provenance: "fixture",
    };
    const unverified = applyStoredClaudeVerification(
      [
        {
          name: "claude",
          status: "connected",
          purpose: "Explains a stored plan.",
          liveCallVerified: false,
          provenance: "fixture",
        },
      ],
      [missingKey],
    );
    expect(unverified[0]?.provenance).toBe("fixture");
    expect(unverified[0]?.liveCallVerified).toBe(false);
    const closed = applyStoredClaudeVerification(
      [missingKey],
      [
        {
          name: "claude",
          status: "connected",
          purpose: "stored",
          liveCallVerified: true,
          lastVerifiedAt: "2026-10-24T12:00:00.000Z",
        },
      ],
    );
    expect(closed[0]?.status).toBe("not_configured");
    expect(closed[0]?.provenance).toBe("fixture");
  });
});

describe("market row", () => {
  const alpacaKeys = [
    "LIQUIDITY_ENABLE_LIVE_MARKET_DATA",
    "ALPACA_API_KEY_ID",
    "ALPACA_API_SECRET_KEY",
  ] as const;
  const saved = new Map<string, string | undefined>();

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    for (const key of alpacaKeys) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("follows the Alpaca gate and does not claim a live bar before one is stored", async () => {
    for (const key of alpacaKeys) saved.set(key, process.env[key]);
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    delete process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA;
    delete process.env.ALPACA_API_KEY_ID;
    delete process.env.ALPACA_API_SECRET_KEY;
    const closed = await readAdapterHealth();
    const closedMarket = closed.find((row) => row.name === "market");
    expect(closedMarket?.status).toBe("not_configured");
    expect(closedMarket?.provenance).toBe("fixture");
    expect(closedMarket?.liveCallVerified).toBe(false);
    expect(closedMarket?.purpose).toMatch(/Alpaca/);
    expect(closedMarket?.fallbackReason ?? "").not.toMatch(/cut/i);

    process.env.LIQUIDITY_ENABLE_LIVE_MARKET_DATA = "true";
    process.env.ALPACA_API_KEY_ID = "test-alpaca-key-id";
    process.env.ALPACA_API_SECRET_KEY = "test-alpaca-secret-value";
    const open = await readAdapterHealth();
    const openMarket = open.find((row) => row.name === "market");
    expect(openMarket).toMatchObject({
      status: "connected",
      provenance: "fixture",
      liveCallVerified: false,
    });
    expect(openMarket?.fallbackReason).toMatch(/No daily-bar read has succeeded/);
  });
});
