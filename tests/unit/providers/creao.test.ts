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

describe("live run shape", () => {
  it("keeps a pending run live when result is null", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      return json({
        id: "11111111-1111-4111-8111-111111111111",
        status: "pending",
        threadId: "thread-1",
        result: null,
        errorCode: null,
        startedAt: "2026-10-24T00:00:00.000Z",
        completedAt: null,
        createdAt: "2026-10-24T00:00:00.000Z",
      });
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("pending");
    expect(polled.provenance).toBe("live");
    expect(polled.fallbackReason).toBeUndefined();
  });

  it("reads the JSON artifact and does not send the key to S3", async () => {
    const logs: string[] = [];
    const calls: { url: string; authorization: string | null; redirect: RequestRedirect | null }[] =
      [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(url),
        authorization: headers.get("authorization"),
        redirect: init?.redirect ?? null,
      });
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("amazonaws.com")) return json(PROPOSAL);
      if (String(url).includes("/artifacts/download")) {
        return new Response(null, { status: 302, headers: { location: S3_URL } });
      }
      return json(artifactRun(metadataText()));
    });
    const adapter = liveAdapter(fetchImpl, (message) => logs.push(message));
    const started = await adapter.startRecovery(packet());
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("completed");
    expect(polled.provenance).toBe("live");
    expect(polled.proposedCandidateId).toBe("cand-1");
    expect(polled.evidenceRefs).toEqual(["payroll-delayed"]);
    const shown = `${JSON.stringify(polled)}\n${logs.join("\n")}`;
    expect(shown).not.toContain("owner@example.com");
    expect(shown).not.toContain("operator");
    const artifact = calls.find((call) => call.url.includes("/artifacts/download"));
    const redirected = calls.find((call) => call.url.includes("amazonaws.com"));
    expect(artifact).toMatchObject({
      authorization: `Bearer ${KEY}`,
      redirect: "manual",
    });
    expect(redirected).toMatchObject({ authorization: null, redirect: "manual" });
    expect(redirected?.url.startsWith("https://")).toBe(true);
  });

  it("falls back when the artifact proposes an id that was not approved", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("amazonaws.com")) {
        return json({ ...PROPOSAL, proposedCandidateId: "cand-other" });
      }
      if (String(url).includes("/artifacts/download")) {
        return new Response(null, { status: 302, headers: { location: S3_URL } });
      }
      return json(artifactRun(metadataText()));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("failed");
    expect(polled.provenance).toBe("fixture");
    expect(polled.fallbackReason).toBe(CREAO_CONTENT_FALLBACK);
    expect(polled.proposedCandidateId).toBeUndefined();
    expect(JSON.stringify(polled)).not.toContain("owner@example.com");
  });

  it("keeps the stored run pending when one poll fails to parse", async () => {
    const logs: string[] = [];
    let polls = 0;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      polls += 1;
      if (polls === 1) {
        return json({
          id: "11111111-1111-4111-8111-111111111111",
          status: "pending",
          result: { text: 12, operator: "owner@example.com" },
        });
      }
      return json(completedBody(PROPOSAL));
    });
    const adapter = liveAdapter(fetchImpl, (message) => logs.push(message));
    const started = await adapter.startRecovery(packet());
    const first = await adapter.getRecovery(started.recoveryRunId);
    expect(first.providerStatus).toBe("pending");
    expect(first.provenance).toBe("live");
    expect(first.recoveryRunId).toBe(started.recoveryRunId);
    expect(logs.join("\n")).not.toContain("fixture");
    expect(JSON.stringify(first)).not.toContain("owner@example.com");
    const second = await adapter.getRecovery(started.recoveryRunId);
    expect(second.providerStatus).toBe("completed");
    expect(second.provenance).toBe("live");
    expect(second.proposedCandidateId).toBe("cand-1");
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
const S3_URL =
  "https://storage-bucket-creao-user-upload-production.s3.us-west-2.amazonaws.com/liquidity-recovery-work-alex-1.json";

/**
 * @param fetchImpl - Stubbed fetch.
 * @param log - Optional log sink.
 * @returns A live CREAO adapter. The key is a test placeholder.
 * Side effects: none until a method is called.
 */
function liveAdapter(
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>,
  log?: (message: string) => void,
) {
  return createCreaoAdapter({
    env: { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
    fetchImpl,
    ...(log ? { log } : {}),
  });
}

/**
 * @returns Metadata JSON. The operator email must not leave the adapter.
 * Side effects: none.
 */
function metadataText(): string {
  return JSON.stringify({
    task: "Liquidity recovery investigation",
    input: "{}",
    operator: "owner@example.com",
    children_count: 0,
  });
}

/**
 * @param text - `result.text`. Tests pass metadata, not the proposal.
 * @returns A completed run whose proposal is the artifact.
 * Side effects: none.
 */
function artifactRun(text: string) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    status: "completed",
    threadId: "thread-1",
    result: {
      text,
      chatText: "The machine-readable output is the artifact above.",
      artifacts: [
        {
          id: "liquidity-recovery-work-alex-1.json",
          url: `https://agent.creao.ai/api/v1/runs/11111111-1111-4111-8111-111111111111/artifacts/download?artifactId=art-1`,
          type: "application/json",
          title: "Liquidity Recovery Output — work-alex-1",
        },
      ],
    },
    errorCode: null,
    startedAt: "2026-10-24T00:00:00.000Z",
    completedAt: "2026-10-24T00:00:20.000Z",
    createdAt: "2026-10-24T00:00:00.000Z",
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}
