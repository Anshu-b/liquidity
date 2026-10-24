/**
 * CREAO `/v2` adapter. Fetch is stubbed. A failed start does not call `/v1`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildIncidentPacket } from "@/lib/agents";
import { creaoRunHandleSchema } from "@/lib/contracts";
import { createCreaoAdapter } from "@/lib/providers";

const accepted = JSON.parse(
  readFileSync(new URL("./fixtures/creao-run-accepted.json", import.meta.url), "utf8"),
) as unknown;
const completed = JSON.parse(
  readFileSync(new URL("./fixtures/creao-run-completed.json", import.meta.url), "utf8"),
) as unknown;
const me = JSON.parse(
  readFileSync(new URL("./fixtures/creao-me.json", import.meta.url), "utf8"),
) as unknown;

const KEY = "cr_sk_test_project_key";

function packet() {
  return buildIncidentPacket({
    workItemId: "work-alex-1",
    snapshotVersion: 4,
    beforePlanSummary: "Savings contribution was $1,519.00.",
    afterPlanSummary: "Savings contribution is $3,709.00.",
    infeasibilityReasons: ["payroll-delayed"],
    allowedActions: ["recompute"],
  });
}

describe("buildIncidentPacket", () => {
  it("rejects a summary that looks like a credential", () => {
    expect(() =>
      buildIncidentPacket({
        workItemId: "work-alex-1",
        snapshotVersion: 1,
        beforePlanSummary: "before",
        afterPlanSummary: "api_key=abc",
      }),
    ).toThrow(/secret/);
  });
});

describe("createCreaoAdapter", () => {
  it("returns a failed fixture handle and does not call the network", async () => {
    const fetchImpl = vi.fn();
    const adapter = createCreaoAdapter({ env: {}, fetchImpl });
    const handle = await adapter.startRecovery(packet());
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(handle.provenance).toBe("fixture");
    expect(handle.providerStatus).toBe("failed");
    expect(handle.analysis).toContain("$1,519.00");
    expect(handle.analysis).toContain("$3,709.00");
    expect(creaoRunHandleSchema.safeParse({ ...handle, providerStatus: "completed" }).success).toBe(
      false,
    );
    const again = await adapter.getRecovery(handle.recoveryRunId);
    expect(again.provenance).toBe("fixture");
  });

  it("posts to /v2/runs and polls that run without calling /v1", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(String(url));
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
      if (String(url).endsWith("/v2/me")) return json(me);
      if (init?.method === "POST") {
        expect(String(url)).toContain("/v2/runs");
        expect(String(url)).not.toContain("/v1/");
        const body = JSON.parse(String(init.body)) as {
          agent_id: string;
          input: { workItemId: string };
        };
        expect(body.agent_id).toBe("dddee649-9517-4da1-9f1b-86acefb366b3");
        expect(body.input.workItemId).toBe("work-alex-1");
        return json(accepted, 202);
      }
      return json(completed);
    });
    const lines: string[] = [];
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
      log: (line) => lines.push(line),
    });
    const health = await adapter.healthCheck();
    expect(health).toMatchObject({
      status: "connected",
      liveCallVerified: true,
      provenance: "live",
    });
    const started = await adapter.startRecovery(packet());
    expect(started.provenance).toBe("live");
    expect(started.providerStatus).toBe("pending");
    expect(started.externalReference).toBe("11111111-1111-4111-8111-111111111111");
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("completed");
    expect(polled.provenance).toBe("live");
    expect(polled.analysis).toContain("Payroll timing");
    expect(urls.every((url) => !url.includes("/v1/"))).toBe(true);
    expect(lines.join("\n")).not.toContain(KEY);
  });

  it("falls back when the start call fails and still does not try /v1", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ error: "SERVICE_UNAVAILABLE" }), { status: 503 });
    });
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const handle = await adapter.startRecovery(packet());
    expect(handle.provenance).toBe("fixture");
    expect(handle.providerStatus).toBe("failed");
    expect(urls.every((url) => url.includes("/v2/"))).toBe(true);
    expect(urls.some((url) => url.includes("/v1/"))).toBe(false);
  });
});

/**
 * @param body - JSON value.
 * @param status - HTTP status.
 * @returns A JSON response.
 * Side effects: none.
 */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}
