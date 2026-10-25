/**
 * CREAO app API adapter. Fetch is stubbed. A failed start does not call developer.creao.ai.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildIncidentPacket } from "@/lib/agents";
import { creaoRunHandleSchema } from "@/lib/contracts";
import { createCreaoAdapter } from "@/lib/providers";
import { CREAO_COMPLETED_TRANSIENT_LIMIT } from "@/lib/providers/creao/adapter";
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
const EXTERNAL = "22222222-2222-4222-8222-222222222222";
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

  it("keeps a completed reply with no proposal running, then fixtures after the limit", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      return json(completedBody("The input did not match the market analysis form."));
    });
    const adapter = createCreaoAdapter({
      env: { CREAO_API_KEY: KEY, CREAO_AGENT_ID: APP_ID, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const started = await adapter.startRecovery(packet());
    for (let attempt = 0; attempt < CREAO_COMPLETED_TRANSIENT_LIMIT; attempt += 1) {
      const polled = await adapter.getRecovery(started.recoveryRunId);
      expect(polled.providerStatus).toBe("running");
      expect(polled.provenance).toBe("live");
      expect(polled.fallbackReason).toContain("artifact missing");
      expect(polled.analysis).toBeUndefined();
    }
    const exhausted = await adapter.getRecovery(started.recoveryRunId);
    expect(exhausted.providerStatus).toBe("failed");
    expect(exhausted.provenance).toBe("fixture");
    expect(exhausted.fallbackReason).toBe(CREAO_CONTENT_FALLBACK);
    expect(exhausted.externalReference).toBe("11111111-1111-4111-8111-111111111111");
    expect(exhausted.analysis).not.toContain("market analysis");
    expect(
      creaoRunHandleSchema.safeParse({ ...exhausted, providerStatus: "completed" }).success,
    ).toBe(false);
    const calls = fetchImpl.mock.calls.length;
    const again = await adapter.getRecovery(started.recoveryRunId);
    expect(again.provenance).toBe("fixture");
    expect(fetchImpl.mock.calls.length).toBe(calls);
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

  it("keeps the proposal and drops a candidate id that was not approved", async () => {
    const logs: string[] = [];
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
    const adapter = liveAdapter(fetchImpl, (message) => logs.push(message));
    const started = await adapter.startRecovery(packet());
    const polled = await adapter.getRecovery(started.recoveryRunId);
    expect(polled.providerStatus).toBe("completed");
    expect(polled.provenance).toBe("live");
    expect(polled.proposedCandidateId).toBeUndefined();
    expect(polled.failureCause).toBe(PROPOSAL.failureCause);
    expect(polled.comparison).toBe(PROPOSAL.comparison);
    expect(polled.proposal).toBe(PROPOSAL.proposal);
    expect(polled.evidence).toEqual(PROPOSAL.evidence);
    expect(polled.nextQuestion).toBe(PROPOSAL.nextQuestion);
    expect(polled.warnings?.join(" ")).toContain("cand-other");
    const shown = `${JSON.stringify(polled)}\n${logs.join("\n")}`;
    expect(shown).not.toContain("owner@example.com");
    const calls = fetchImpl.mock.calls.length;
    const cached = await adapter.getRecovery(started.recoveryRunId);
    expect(cached.provenance).toBe("live");
    expect(cached.providerStatus).toBe("completed");
    expect(fetchImpl.mock.calls.length).toBe(calls);
  });

  it("returns a live completion on later reads without calling CREAO", async () => {
    const fetchImpl = artifactFetch();
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const first = await adapter.getRecovery(started.recoveryRunId);
    expect(first.providerStatus).toBe("completed");
    expect(first.provenance).toBe("live");
    expect(first.failureCause).toBe(PROPOSAL.failureCause);
    const calls = fetchImpl.mock.calls.length;
    fetchImpl.mockImplementation(async () => json({ error: "nope" }, 500));
    const second = await adapter.getRecovery(started.recoveryRunId);
    expect(second).toEqual(first);
    expect(fetchImpl.mock.calls.length).toBe(calls);
  });

  it("stays running when a completed run's artifact download returns 429", async () => {
    let downloads = 0;
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("/artifacts/download")) {
        downloads += 1;
        if (downloads === 1) return json({ error: "slow" }, 429);
        return new Response(null, { status: 302, headers: { location: S3_URL } });
      }
      if (String(url).includes("amazonaws.com")) return json(PROPOSAL);
      return json(artifactRun(metadataText()));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const waiting = await adapter.getRecovery(started.recoveryRunId);
    expect(waiting.providerStatus).toBe("running");
    expect(waiting.provenance).toBe("live");
    expect(waiting.fallbackReason).toContain("429");
    expect(waiting.fallbackReason).not.toBe(CREAO_CONTENT_FALLBACK);
    const done = await adapter.getRecovery(started.recoveryRunId);
    expect(done.providerStatus).toBe("completed");
    expect(done.provenance).toBe("live");
    expect(done.proposedCandidateId).toBe("cand-1");
    const calls = fetchImpl.mock.calls.length;
    await adapter.getRecovery(started.recoveryRunId);
    expect(fetchImpl.mock.calls.length).toBe(calls);
  });

  it("stays running when the artifact download returns 500", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("/artifacts/download")) return json({ error: "down" }, 500);
      return json(artifactRun(metadataText()));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const waiting = await adapter.getRecovery(started.recoveryRunId);
    expect(waiting.providerStatus).toBe("running");
    expect(waiting.provenance).toBe("live");
    expect(waiting.fallbackReason).toContain("http 500");
    expect(waiting.fallbackReason).not.toBe(CREAO_CONTENT_FALLBACK);
  });

  it("stays running when the artifact download throws", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("/artifacts/download")) throw new Error("socket reset");
      return json(artifactRun(metadataText()));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const waiting = await adapter.getRecovery(started.recoveryRunId);
    expect(waiting.providerStatus).toBe("running");
    expect(waiting.provenance).toBe("live");
    expect(waiting.fallbackReason).toContain("artifact download failed");
    expect(JSON.stringify(waiting)).not.toContain("socket reset");
  });

  it("does not count a 429 before CREAO reports completed toward the fixture limit", async () => {
    let phase: "limited" | "pending" | "done" = "limited";
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (phase === "limited") return json({ error: "slow" }, 429);
      if (phase === "pending") {
        return json({
          id: "11111111-1111-4111-8111-111111111111",
          status: "pending",
          result: null,
        });
      }
      return json(completedBody(PROPOSAL));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const limited = await adapter.getRecovery(started.recoveryRunId);
    expect(limited.providerStatus).toBe("pending");
    expect(limited.provenance).toBe("live");
    expect(limited.fallbackReason).toContain("429");
    phase = "pending";
    const still = await adapter.getRecovery(started.recoveryRunId);
    expect(still.providerStatus).toBe("pending");
    expect(still.provenance).toBe("live");
    phase = "done";
    const done = await adapter.getRecovery(started.recoveryRunId);
    expect(done.providerStatus).toBe("completed");
    expect(done.provenance).toBe("live");
  });

  it("treats a 429 on a completed run as running, then accepts the proposal", async () => {
    let phase: "missing" | "limited" | "done" = "missing";
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (phase === "missing") return json(completedBody("not a proposal"));
      if (phase === "limited") return json({ error: "slow" }, 429);
      return json(completedBody(PROPOSAL));
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const missing = await adapter.getRecovery(started.recoveryRunId);
    expect(missing.providerStatus).toBe("running");
    expect(missing.fallbackReason).toContain("artifact missing");
    phase = "limited";
    const limited = await adapter.getRecovery(started.recoveryRunId);
    expect(limited.providerStatus).toBe("running");
    expect(limited.provenance).toBe("live");
    expect(limited.fallbackReason).toContain("429");
    expect(limited.fallbackReason).not.toBe(CREAO_CONTENT_FALLBACK);
    phase = "done";
    const done = await adapter.getRecovery(started.recoveryRunId);
    expect(done.providerStatus).toBe("completed");
    expect(done.provenance).toBe("live");
    expect(done.proposedCandidateId).toBe("cand-1");
  });

  it("fixtures immediately when the downloaded artifact is not a proposal", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      if (String(url).includes("amazonaws.com")) return json({ note: "market analysis form" });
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
    expect(polled.analysis).not.toContain("market analysis");
    const calls = fetchImpl.mock.calls.length;
    await adapter.getRecovery(started.recoveryRunId);
    expect(fetchImpl.mock.calls.length).toBe(calls);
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

describe("cold process", () => {
  it("polls a pending run by the stored external id and never uses a creao- URL", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return json({ id: EXTERNAL, status: "pending", result: null });
    });
    const adapter = liveAdapter(fetchImpl);
    const handle = await adapter.getRecovery("creao-cold-pending", EXTERNAL);
    expect(handle.recoveryRunId).toBe("creao-cold-pending");
    expect(handle.externalReference).toBe(EXTERNAL);
    expect(handle.providerStatus).toBe("pending");
    expect(handle.provenance).toBe("live");
    expect(urls).toEqual([`https://agent.creao.ai/api/v1/apps/${APP_ID}/runs/${EXTERNAL}`]);
  });

  it("polls a completed run by the stored external id and then uses the cache", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return json({ ...completedBody(PROPOSAL), id: EXTERNAL });
    });
    const adapter = liveAdapter(fetchImpl);
    const handle = await adapter.getRecovery("creao-cold-done", EXTERNAL);
    expect(handle.providerStatus).toBe("completed");
    expect(handle.provenance).toBe("live");
    expect(handle.externalReference).toBe(EXTERNAL);
    expect(handle.recoveryRunId).toBe("creao-cold-done");
    expect(handle.failureCause).toBe(PROPOSAL.failureCause);
    expect(handle.proposedCandidateId).toBe("cand-1");
    expect(JSON.stringify(handle)).not.toContain("@");
    const calls = urls.length;
    const again = await adapter.getRecovery("creao-cold-done", EXTERNAL);
    expect(again).toEqual(handle);
    expect(urls).toHaveLength(calls);
    expect(urls.some((url) => url.includes("/runs/creao-"))).toBe(false);
  });

  it("does not request a synthetic creao- local id", async () => {
    const fetchImpl = vi.fn();
    const adapter = liveAdapter(fetchImpl);
    const handle = await adapter.getRecovery("creao-cold-missing");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(handle.provenance).toBe("fixture");
    expect(handle.providerStatus).toBe("failed");
    expect(handle.fallbackReason).toBe("CREAO run id is not stored.");
  });

  it("makes one status request when CREAO returns 429", async () => {
    let statusCalls = 0;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      statusCalls += 1;
      return json({ error: "slow" }, 429);
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const limited = await adapter.getRecovery(started.recoveryRunId);
    expect(limited.providerStatus).toBe("pending");
    expect(limited.provenance).toBe("live");
    expect(limited.fallbackReason).toContain("429");
    expect(statusCalls).toBe(1);
  });

  it("shares one in-flight status request", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let statusCalls = 0;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json(accepted, 202);
      statusCalls += 1;
      await gate;
      return json({
        id: "11111111-1111-4111-8111-111111111111",
        status: "pending",
        result: null,
      });
    });
    const adapter = liveAdapter(fetchImpl);
    const started = await adapter.startRecovery(packet());
    const first = adapter.getRecovery(started.recoveryRunId);
    const second = adapter.getRecovery(started.recoveryRunId);
    release();
    const [left, right] = await Promise.all([first, second]);
    expect(statusCalls).toBe(1);
    expect(left.providerStatus).toBe("pending");
    expect(right.providerStatus).toBe("pending");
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
 * @returns Fetch that serves the proposal artifact and redirects to S3.
 * Side effects: none until the adapter calls it.
 */
function artifactFetch() {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json(accepted, 202);
    if (String(url).includes("amazonaws.com")) return json(PROPOSAL);
    if (String(url).includes("/artifacts/download")) {
      return new Response(null, { status: 302, headers: { location: S3_URL } });
    }
    return json(artifactRun(metadataText()));
  });
}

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
