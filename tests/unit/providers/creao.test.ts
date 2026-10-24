/**
 * CREAO app API adapter. Fetch is stubbed. A failed start does not call developer.creao.ai.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildIncidentPacket } from "@/lib/agents";
import { creaoRunHandleSchema } from "@/lib/contracts";
import { createCreaoAdapter } from "@/lib/providers";
import { CREAO_CONTENT_FALLBACK } from "@/lib/providers/creao/recoveryOutput";
import { probeProviders } from "@/lib/providers/smoke";

const accepted = JSON.parse(
  readFileSync(new URL("./fixtures/creao-run-accepted.json", import.meta.url), "utf8"),
) as unknown;
const runsList = JSON.parse(
  readFileSync(new URL("./fixtures/creao-runs-list.json", import.meta.url), "utf8"),
) as unknown;

const KEY = "capi_test_key";
const APP_ID = "test-app-id";
const PROPOSAL = {
  failureCause: "Payroll was delayed.",
  comparison: "Waiting keeps the due date missed.",
  proposal: "Ask the engine to recompute the approved savings candidate.",
  evidence: ["payroll-delayed"],
  nextQuestion: "Should the engine recompute candidate cand-1?",
  proposedCandidateId: "cand-1",
};

function packet() {
  return buildIncidentPacket({
    workItemId: "work-alex-1",
    snapshotVersion: 4,
    beforePlanSummary: "Savings contribution was $1,519.00.",
    afterPlanSummary: "Savings contribution is $3,709.00.",
    infeasibilityReasons: ["payroll-delayed"],
    approvedCandidateIds: ["cand-1"],
    allowedActions: ["recompute"],
  });
}

function completedBody(response: unknown) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    status: "completed",
    threadId: "thread-1",
    result: {
      text: JSON.stringify({ response: JSON.stringify(response) }),
      chatText: "Payroll was delayed.",
    },
    errorCode: null,
    startedAt: "2026-10-24T00:00:00.000Z",
    completedAt: "2026-10-24T00:00:12.000Z",
    createdAt: "2026-10-24T00:00:00.000Z",
  };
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

  it("requires CREAO_AGENT_ID before it calls the app", async () => {
    const fetchImpl = vi.fn();
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const handle = await adapter.startRecovery(packet());
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(handle.provenance).toBe("fixture");
    expect(handle.fallbackReason).toContain("CREAO_AGENT_ID");
  });

  it("posts inputs.incident and keeps a proposal that matches the contract", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(String(url));
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
      if (init?.method !== "POST" && String(url).endsWith("/runs")) return json(runsList);
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { inputs: { incident: string } };
        expect(body.inputs).toBeTypeOf("object");
        const incident = JSON.parse(body.inputs.incident) as {
          workItemId: string;
          snapshotVersion: string;
        };
        expect(incident.workItemId).toBe("work-alex-1");
        expect(incident.snapshotVersion).toBe("4");
        return json(accepted, 202);
      }
      return json(completedBody(PROPOSAL));
    });
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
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
    expect(polled.analysis).toContain("Payroll was delayed.");
    expect(polled.proposedCandidateId).toBe("cand-1");
    expect(polled.evidenceRefs).toEqual(["payroll-delayed"]);
    expect(
      urls.every((url) => url.startsWith(`https://agent.creao.ai/api/v1/apps/${APP_ID}`)),
    ).toBe(true);
    expect(urls.some((url) => url.includes("developer.creao.ai") || url.includes("/v2/"))).toBe(
      false,
    );
  });

  it("marks a completed market-analysis reply as fixture", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      return json(completedBody("The input did not match the market analysis form."));
    });
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const started = await adapter.startRecovery(packet());
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("failed");
    expect(polled.provenance).toBe("fixture");
    expect(polled.fallbackReason).toBe(CREAO_CONTENT_FALLBACK);
    expect(polled.externalReference).toBe("11111111-1111-4111-8111-111111111111");
    expect(polled.analysis).not.toContain("market analysis");
    expect(creaoRunHandleSchema.safeParse({ ...polled, providerStatus: "completed" }).success).toBe(
      false,
    );
  });

  it("falls back when the start call fails and still does not try developer.creao.ai", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ error: "SERVICE_UNAVAILABLE" }), { status: 503 });
    });
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const handle = await adapter.startRecovery(packet());
    expect(handle.provenance).toBe("fixture");
    expect(handle.providerStatus).toBe("failed");
    expect(urls.every((url) => url.includes(`/api/v1/apps/${APP_ID}/runs`))).toBe(true);
    expect(urls.some((url) => url.includes("developer.creao.ai"))).toBe(false);
  });
});

describe("probeProviders CREAO", () => {
  it("passes on GET /runs and does not start a run", async () => {
    const methods: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      methods.push(init?.method ?? "GET");
      expect(String(url)).toBe(`https://agent.creao.ai/api/v1/apps/${APP_ID}/runs`);
      return json(runsList);
    });
    const results = await probeProviders(
      { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    );
    const creao = results.find((result) => result.provider === "creao");
    expect(creao).toMatchObject({ outcome: "pass", detail: "runs 200" });
    expect(methods).toEqual(["GET"]);
    expect(JSON.stringify(results)).not.toContain(KEY);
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
