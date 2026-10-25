/**
 * Production origin selection. The probe is injected so the test does not call the network.
 */
import { describe, expect, it } from "vitest";
import { fetchBackend, resolveProductionOrigin } from "../../../extension/src/backend";
import { PRODUCTION_BACKEND, PRODUCTION_FALLBACK } from "../../../extension/src/config";

describe("production backend", () => {
  it("uses liquidity-app.biz when that host answers", async () => {
    const resolved = await resolveProductionOrigin(async (origin) => origin === PRODUCTION_BACKEND);
    expect(PRODUCTION_BACKEND).toBe("https://liquidity-app.biz");
    expect(resolved).toEqual({ origin: PRODUCTION_BACKEND, fellBack: false });
  });

  it("falls back to the Vercel origin when the new domain does not answer", async () => {
    const thrown = await resolveProductionOrigin(async () => {
      throw new Error("dns");
    });
    expect(thrown).toEqual({ origin: PRODUCTION_FALLBACK, fellBack: true });
    const missed = await resolveProductionOrigin(async () => false);
    expect(missed.origin).toBe("https://liquidity-ten-eosin.vercel.app");
    expect(missed.fellBack).toBe(true);
  });

  it("retries a failed production call on the fallback origin and leaves localhost alone", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(PRODUCTION_BACKEND) || url.startsWith("http://127.0.0.1:3000")) {
        throw new Error("unreachable");
      }
      return new Response("ok", { status: 200 });
    }) as typeof fetch;
    try {
      const production = await fetchBackend(
        PRODUCTION_BACKEND,
        "/api/purchase-impact",
        { method: "POST" },
        true,
      );
      expect(production.fellBack).toBe(true);
      expect(production.origin).toBe(PRODUCTION_FALLBACK);
      expect(production.response.status).toBe(200);
      await expect(
        fetchBackend(PRODUCTION_FALLBACK, "/api/purchase-impact", { method: "POST" }, true),
      ).resolves.toMatchObject({ fellBack: false });
      await expect(
        fetchBackend("http://127.0.0.1:3000", "/api/purchase-impact", { method: "POST" }, false),
      ).rejects.toThrow(/unreachable/);
    } finally {
      globalThis.fetch = original;
    }
    expect(calls.some((url) => url.startsWith(`${PRODUCTION_FALLBACK}/api/purchase-impact`))).toBe(
      true,
    );
  });
});
