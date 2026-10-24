/**
 * Mode selection, cut adapters, and the smoke probe. No live network.
 */
import { describe, expect, it, vi } from "vitest";
import { ProviderCutError } from "@/lib/providers/errors";
import { selectProviderMode } from "@/lib/providers/mode";
import { redactSecrets } from "@/lib/providers/redact";
import { createProviderRegistry } from "@/lib/providers/registry";
import { probeProviders, smokeExitCode } from "@/lib/providers/smoke";

describe("selectProviderMode", () => {
  it("uses fixture when the key is missing and live when it is set", () => {
    expect(selectProviderMode({}, null).mode).toBe("fixture");
    expect(selectProviderMode({ LIQUIDITY_PROVIDER_MODE: "live" }, null).mode).toBe("fixture");
    expect(selectProviderMode({}, "present").mode).toBe("live");
    expect(selectProviderMode({ LIQUIDITY_PROVIDER_MODE: "fixture" }, "present").mode).toBe(
      "fixture",
    );
  });
});

describe("redactSecrets", () => {
  it("masks keys and bearer tokens", () => {
    const masked = redactSecrets(
      "https://api.example.test/accounts?key=super-secret-nessie-key Bearer cr_sk_test sk-ant-test",
    );
    expect(masked).not.toContain("super-secret-nessie-key");
    expect(masked).not.toContain("cr_sk_test");
    expect(masked).not.toContain("sk-ant-test");
  });
});

describe("cut adapters", () => {
  it("stay not configured and refuse to invent a score, price, or index", async () => {
    const registry = createProviderRegistry({ env: {} });
    expect((await registry.crs.healthCheck()).status).toBe("not_configured");
    expect((await registry.market.healthCheck()).liveCallVerified).toBe(false);
    expect((await registry.fhfa.healthCheck()).provenance).toBe("fixture");
    await expect(registry.crs.readAuthorizedTestReport("test-identity")).rejects.toBeInstanceOf(
      ProviderCutError,
    );
    await expect(registry.market.getPrices(["SCN-A"])).rejects.toBeInstanceOf(ProviderCutError);
    await expect(registry.fhfa.getSeries("scenario-region")).rejects.toBeInstanceOf(
      ProviderCutError,
    );
  });
});

describe("probeProviders", () => {
  it("skips every provider when no keys are set", async () => {
    const fetchImpl = vi.fn();
    const results = await probeProviders({}, fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(results.map((result) => result.outcome)).toEqual(["skip", "skip", "skip"]);
    expect(smokeExitCode(results)).toBe(0);
    expect(JSON.stringify(results)).not.toMatch(/sk-ant-|cr_sk_|key=/);
  });

  it("fails a live probe that returns an error and does not print the key", async () => {
    const key = "super-secret-nessie-key";
    const fetchImpl = vi.fn(async () => new Response("no", { status: 401 }));
    const results = await probeProviders(
      { NESSIE_API_KEY: key, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    );
    const nessie = results.find((result) => result.provider === "nessie");
    expect(nessie?.outcome).toBe("fail");
    expect(nessie?.detail).not.toContain(key);
    expect(smokeExitCode(results)).toBe(1);
  });
});
