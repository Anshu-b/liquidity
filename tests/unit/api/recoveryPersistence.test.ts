/**
 * Stored live recoveries. A later read does not call CREAO, and a fixture cannot replace it.
 */
import { describe, expect, it, vi } from "vitest";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { beginRecovery, readRecovery, recoveryWatches } from "@/app/api/_lib/recovery";
import type {
  CreaoAdapter,
  CreaoIncidentPacket,
  CreaoRunHandle,
  StoredRecoveryResult,
} from "@/lib/contracts";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";

const EXTERNAL = "22222222-2222-4222-8222-222222222222";

const PROPOSAL = {
  failureCause: "Payroll was delayed.",
  comparison: "Waiting keeps the due date missed.",
  proposal: "Ask the engine to recompute the approved savings candidate.",
  evidence: ["payroll-delayed"],
  nextQuestion: "Should the engine recompute the savings candidate?",
};

describe("recovery persistence", () => {
  it("returns the stored live proposal and ignores a later fixture", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    const ready = await planAlex(gateway, session);
    const work = ready.snapshot.workItems[0];
    expect(work).toBeDefined();
    if (!work) return;
    let approved: string[] = [];
    let fixture = false;
    const getRecovery = vi.fn(async (recoveryRunId: string): Promise<CreaoRunHandle> => {
      if (fixture) {
        return {
          recoveryRunId,
          providerStatus: "failed",
          evidenceRefs: [],
          provenance: "fixture",
          fallbackReason: "degraded: CREAO completed without a Recovery Investigator proposal",
          analysis: "fixture note",
        };
      }
      const candidate = approved[0];
      return {
        recoveryRunId,
        providerStatus: "completed",
        externalReference: "11111111-1111-4111-8111-111111111111",
        provenance: "live",
        analysis: "Failure: Payroll was delayed.",
        ...PROPOSAL,
        evidenceRefs: [...PROPOSAL.evidence],
        ...(candidate ? { proposedCandidateId: candidate } : {}),
      };
    });
    const creao = fakeCreao("creao-live-1", getRecovery, (packet) => {
      approved = [...packet.approvedCandidateIds];
    });
    const started = await beginRecovery({
      gateway,
      session,
      workItemId: work.id,
      expectedSnapshotVersion: ready.snapshot.snapshotVersion,
      httpRequestId: "req-recovery-live",
      creao,
    });
    expect(started.provenance).toBe("live");
    await recoveryWatches();
    expect(getRecovery).toHaveBeenCalledTimes(1);
    const status = await readRecovery({
      session,
      recoveryRunId: started.recoveryRunId,
      requestId: "req-recovery-read",
      gateway,
      creao,
    });
    expect(getRecovery).toHaveBeenCalledTimes(1);
    expect(status.status).toBe("completed");
    expect(status.provenance).toBe("live");
    expect(status.failureCause).toBe(PROPOSAL.failureCause);
    expect(status.comparison).toBe(PROPOSAL.comparison);
    expect(status.proposal).toBe(PROPOSAL.proposal);
    expect(status.evidence).toEqual(PROPOSAL.evidence);
    expect(status.nextQuestion).toBe(PROPOSAL.nextQuestion);
    expect(status.evidenceRefs).toEqual(PROPOSAL.evidence);
    expect(approved.length).toBeGreaterThan(0);
    expect(status.proposedCandidateId).toBe(approved[0]);
    expect(status.recommendedCandidateId).toBe(approved[0]);
    expect(status.recommendationSource).toBe("creao");
    fixture = true;
    const again = await readRecovery({
      session,
      recoveryRunId: started.recoveryRunId,
      requestId: "req-recovery-again",
      gateway,
      creao,
    });
    expect(getRecovery).toHaveBeenCalledTimes(1);
    expect(again.status).toBe("completed");
    expect(again.provenance).toBe("live");
    expect(again.failureCause).toBe(PROPOSAL.failureCause);
    expect(JSON.stringify(again)).not.toContain("@");
  });

  it("clears a proposed candidate id that was not approved", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    const ready = await planAlex(gateway, session);
    const work = ready.snapshot.workItems[0];
    expect(work).toBeDefined();
    if (!work) return;
    let approved: string[] = [];
    const getRecovery = vi.fn(async (recoveryRunId: string): Promise<CreaoRunHandle> => ({
      recoveryRunId,
      providerStatus: "completed",
      provenance: "live",
      ...PROPOSAL,
      proposedCandidateId: "not-a-real-candidate",
      evidenceRefs: [...PROPOSAL.evidence],
    }));
    const creao = fakeCreao("creao-bad-id-1", getRecovery, (packet) => {
      approved = [...packet.approvedCandidateIds];
    });
    const started = await beginRecovery({
      gateway,
      session,
      workItemId: work.id,
      expectedSnapshotVersion: ready.snapshot.snapshotVersion,
      httpRequestId: "req-recovery-bad-id",
      creao,
    });
    await recoveryWatches();
    const status = await readRecovery({
      session,
      recoveryRunId: started.recoveryRunId,
      requestId: "req-recovery-bad-read",
      gateway,
      creao,
    });
    expect(status.status).toBe("completed");
    expect(status.provenance).toBe("live");
    expect(status.proposedCandidateId).toBeUndefined();
    expect(approved.length).toBeGreaterThan(0);
    expect(status.recommendedCandidateId).toBe(approved[0]);
    expect(status.recommendationSource).toBe("engine");
    expect(status.warnings?.join(" ")).toContain("not-a-real-candidate");
    expect(status.failureCause).toBe(PROPOSAL.failureCause);
    expect(JSON.stringify(status)).not.toContain('"proposedCandidateId"');
    expect(getRecovery).toHaveBeenCalledTimes(1);
  });

  it("reads a pending run by the stored external id when the process cache is empty", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    await planAlex(gateway, session);
    const providerRunId = await openRun(gateway, session, "req-cold-pending");
    await seed(gateway, session, {
      recoveryRunId: "creao-cold-pending",
      providerRunId,
      status: "pending",
      provenance: "live",
      externalReference: EXTERNAL,
      evidenceRefs: [],
    });
    const getRecovery = vi.fn(
      async (recoveryRunId: string, externalReference?: string): Promise<CreaoRunHandle> => {
        expect(recoveryRunId).toBe("creao-cold-pending");
        expect(externalReference).toBe(EXTERNAL);
        expect(recoveryRunId.startsWith("creao-")).toBe(true);
        return {
          recoveryRunId,
          providerStatus: "pending",
          externalReference,
          evidenceRefs: [],
          provenance: "live",
        };
      },
    );
    const creao = fakeCreao("unused", getRecovery, () => undefined);
    const status = await readRecovery({
      session,
      recoveryRunId: "creao-cold-pending",
      requestId: "req-cold-pending-read",
      gateway,
      creao,
    });
    expect(status.status).toBe("pending");
    expect(status.provenance).toBe("live");
    const again = await readRecovery({
      session,
      recoveryRunId: "creao-cold-pending",
      requestId: "req-cold-pending-again",
      gateway,
      creao,
    });
    expect(again.status).toBe("pending");
    expect(getRecovery).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(again)).not.toContain("@");
    const workspace = await gateway.getWorkspace(session);
    expect(
      workspace.snapshot.providerStatuses.find((row) => row.name === "creao")?.status,
    ).not.toBe("connected");
  });

  it("reads a stored live completion without calling CREAO when the process cache is empty", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    await planAlex(gateway, session);
    const providerRunId = await openRun(gateway, session, "req-cold-done");
    await seed(gateway, session, {
      recoveryRunId: "creao-cold-done",
      providerRunId,
      status: "completed",
      provenance: "live",
      externalReference: EXTERNAL,
      analysis: "Failure: Payroll was delayed.",
      ...PROPOSAL,
      evidenceRefs: [...PROPOSAL.evidence],
    });
    const getRecovery = vi.fn(async (): Promise<CreaoRunHandle> => {
      return {
        recoveryRunId: "creao-cold-done",
        providerStatus: "failed",
        evidenceRefs: [],
        provenance: "fixture",
        fallbackReason: "degraded: CREAO completed without a Recovery Investigator proposal",
        analysis: "fixture note",
      };
    });
    const creao = fakeCreao("unused", getRecovery, () => undefined);
    const status = await readRecovery({
      session,
      recoveryRunId: "creao-cold-done",
      requestId: "req-cold-done-read",
      gateway,
      creao,
    });
    expect(getRecovery).not.toHaveBeenCalled();
    expect(status.status).toBe("completed");
    expect(status.provenance).toBe("live");
    expect(status.failureCause).toBe(PROPOSAL.failureCause);
    expect(status.comparison).toBe(PROPOSAL.comparison);
    expect(status.proposal).toBe(PROPOSAL.proposal);
    expect(status.evidence).toEqual(PROPOSAL.evidence);
    expect(status.nextQuestion).toBe(PROPOSAL.nextQuestion);
    expect(JSON.stringify(status)).not.toContain("@");
    const workspace = await gateway.getWorkspace(session);
    expect(workspace.snapshot.providerStatuses.find((row) => row.name === "creao")).toMatchObject({
      status: "connected",
      liveCallVerified: true,
    });
  });

  it("finishes a pending run from the stored external id on GET alone", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    await planAlex(gateway, session);
    const providerRunId = await openRun(gateway, session, "req-cold-finish");
    await seed(gateway, session, {
      recoveryRunId: "creao-cold-finish",
      providerRunId,
      status: "pending",
      provenance: "live",
      externalReference: EXTERNAL,
      evidenceRefs: [],
    });
    const getRecovery = vi.fn(
      async (recoveryRunId: string, externalReference?: string): Promise<CreaoRunHandle> => ({
        recoveryRunId,
        providerStatus: "completed",
        externalReference,
        provenance: "live",
        analysis: "Failure: Payroll was delayed.",
        ...PROPOSAL,
        evidenceRefs: [...PROPOSAL.evidence],
      }),
    );
    const creao = fakeCreao("unused", getRecovery, () => undefined);
    const status = await readRecovery({
      session,
      recoveryRunId: "creao-cold-finish",
      requestId: "req-cold-finish-read",
      gateway,
      creao,
    });
    expect(getRecovery).toHaveBeenCalledTimes(1);
    expect(getRecovery.mock.calls[0]?.[1]).toBe(EXTERNAL);
    expect(status.status).toBe("completed");
    expect(status.provenance).toBe("live");
    expect(status.failureCause).toBe(PROPOSAL.failureCause);
    const again = await readRecovery({
      session,
      recoveryRunId: "creao-cold-finish",
      requestId: "req-cold-finish-again",
      gateway,
      creao,
    });
    expect(getRecovery).toHaveBeenCalledTimes(1);
    expect(again.provenance).toBe("live");
    expect(again.status).toBe("completed");
    const workspace = await gateway.getWorkspace(session);
    expect(workspace.snapshot.providerStatuses.find((row) => row.name === "creao")?.status).toBe(
      "connected",
    );
  });
});

async function openRun(
  gateway: ConvexGateway,
  session: GatewaySession,
  requestId: string,
): Promise<string> {
  const started = await gateway.startProviderRun(session, {
    provider: "creao",
    operation: "startRecovery",
    requestId,
  });
  if (!started.ok) throw new Error(started.message);
  return started.providerRunId;
}

async function seed(
  gateway: ConvexGateway,
  session: GatewaySession,
  row: StoredRecoveryResult,
): Promise<void> {
  const saved = await gateway.saveRecoveryResult(session, row);
  if (!saved.ok) throw new Error(saved.message);
}

async function openAlex(gateway: ConvexGateway): Promise<GatewaySession> {
  const created = await gateway.createSession("alex");
  if (!created.ok) throw new Error(created.message);
  return { sessionId: created.sessionId, sessionToken: created.sessionToken };
}

async function planAlex(gateway: ConvexGateway, session: GatewaySession) {
  const workspace = await gateway.getWorkspace(session);
  await recomputePlan(
    gateway,
    session,
    {
      obligationIds: workspace.snapshot.obligations.map((row) => row.id),
      horizonDays: 60,
      expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
    },
    null,
  );
  return gateway.getWorkspace(session);
}

/**
 * @param getRecovery - Poll stub. The test counts calls.
 * @param onStart - Receives the incident so the poll can echo an approved id.
 * @returns An adapter that starts one pending live run.
 * Side effects: none until a method is called.
 */
function fakeCreao(
  recoveryRunId: string,
  getRecovery: (recoveryRunId: string, externalReference?: string) => Promise<CreaoRunHandle>,
  onStart: (packet: CreaoIncidentPacket) => void,
): CreaoAdapter {
  return {
    getCapabilities: () => ({
      provider: "creao",
      operations: ["startRecovery", "getRecovery"],
      enabled: true,
    }),
    healthCheck: async () => ({
      name: "creao",
      status: "connected",
      purpose: "test",
      liveCallVerified: true,
      provenance: "live",
    }),
    startRecovery: async (packet) => {
      onStart(packet);
      return {
        recoveryRunId,
        providerStatus: "pending",
        evidenceRefs: [],
        provenance: "live",
      };
    },
    getRecovery,
  };
}
