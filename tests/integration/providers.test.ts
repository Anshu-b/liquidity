import { afterAll, describe, expect, it } from "vitest";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { explainStoredPlan } from "@/app/api/_lib/assistant";
import {
  beginRecovery,
  readRecovery,
  recoveryIsFinished,
  recoveryWatches,
} from "@/app/api/_lib/recovery";
import {
  ledgerFromActivity,
  transferEnablesExecution,
  transferOnce,
} from "@/app/api/_lib/nessieLedger";
import { readAdapterHealth } from "@/app/api/_lib/providerStatus";
import { createClaudeAdapter } from "@/lib/agents";
import { fundingPlanSchema } from "@/lib/contracts";

const ADAPTER_KEY = "__liquidityAdapters";
const previousMode = process.env.LIQUIDITY_PROVIDER_MODE;

describe("provider wiring", () => {
  afterAll(() => {
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    if (previousMode === undefined) delete process.env.LIQUIDITY_PROVIDER_MODE;
    else process.env.LIQUIDITY_PROVIDER_MODE = previousMode;
  });

  it("copies a fixture explanation and does not store it as a completed run", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const created = await gateway.createSession("alex");
    if (!created.ok) throw new Error(created.message);
    const session = { sessionId: created.sessionId, sessionToken: created.sessionToken };
    const workspace = await gateway.getWorkspace(session);
    const plan = await recomputePlan(
      gateway,
      session,
      {
        obligationIds: workspace.snapshot.obligations.map((row) => row.id),
        horizonDays: 60,
        expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
      },
      null,
    );
    const claude = createClaudeAdapter({ env: { LIQUIDITY_PROVIDER_MODE: "fixture" } });
    const explained = await explainStoredPlan({
      gateway,
      session,
      message: "Why this plan?",
      planId: plan.plan.id,
      expectedSnapshotVersion: plan.snapshotVersion,
      httpRequestId: "req_explain_01",
      claude,
    });
    expect(explained.provenance).toBe("fixture");
    expect(explained.modelStatus).toBe("unavailable");
    expect(
      explained.evidenceRefs.some((fact) => fact.includes("151900") || fact.includes("$1,519")),
    ).toBe(true);
    expect(fundingPlanSchema.safeParse(explained).success).toBe(false);
    const after = await gateway.getWorkspace(session);
    const claudeStatus = after.snapshot.providerStatuses.find((row) => row.name === "claude");
    expect(claudeStatus?.status).not.toBe("connected");
    expect(claudeStatus?.liveCallVerified).toBe(false);
  });

  it("does not treat a fixture CREAO handle as a finished run", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const created = await gateway.createSession("alex");
    if (!created.ok) throw new Error(created.message);
    const session = { sessionId: created.sessionId, sessionToken: created.sessionToken };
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
    const ready = await gateway.getWorkspace(session);
    const work = ready.snapshot.workItems[0];
    expect(work).toBeDefined();
    if (!work) return;
    const { createCreaoAdapter } = await import("@/lib/providers");
    const creao = createCreaoAdapter({ env: { LIQUIDITY_PROVIDER_MODE: "fixture" } });
    const started = await beginRecovery({
      gateway,
      session,
      workItemId: work.id,
      expectedSnapshotVersion: ready.snapshot.snapshotVersion,
      httpRequestId: "req_recovery_01",
      creao,
    });
    expect(started.providerStatus).toBe("failed");
    expect(started.provenance).toBe("fixture");
    await recoveryWatches();
    const status = await readRecovery({
      session,
      recoveryRunId: started.recoveryRunId,
      requestId: "req_recovery_read",
      gateway,
      creao,
    });
    expect(status.status).not.toBe("completed");
    expect(status.provenance).toBe("fixture");
    expect(
      recoveryIsFinished({
        recoveryRunId: status.recoveryRunId,
        providerStatus: "failed",
        evidenceRefs: status.evidenceRefs,
        provenance: "fixture",
      }),
    ).toBe(false);
    const after = await gateway.getWorkspace(session);
    const creaoStatus = after.snapshot.providerStatuses.find((row) => row.name === "creao");
    expect(creaoStatus?.liveCallVerified).toBe(false);
    expect(creaoStatus?.status).not.toBe("connected");
  });

  it("reports fixture provenance and keeps cut adapters unconfigured", async () => {
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    process.env.LIQUIDITY_PROVIDER_MODE = "fixture";
    const alpacaKeys = [
      "LIQUIDITY_ENABLE_LIVE_MARKET_DATA",
      "ALPACA_API_KEY_ID",
      "ALPACA_API_SECRET_KEY",
    ] as const;
    const saved = alpacaKeys.map((key) => [key, process.env[key]] as const);
    for (const key of alpacaKeys) delete process.env[key];
    try {
      const rows = await readAdapterHealth();
      expect(rows.map((row) => row.name).sort()).toEqual(
        ["auth0", "claude", "creao", "crs", "fhfa", "market", "nessie"].sort(),
      );
      for (const row of rows) {
        expect(row.provenance).toBe("fixture");
        expect(row.liveCallVerified).toBe(false);
        expect(row.status).not.toBe("connected");
      }
      expect(rows.find((row) => row.name === "crs")?.status).toBe("not_configured");
      const market = rows.find((row) => row.name === "market");
      expect(market?.status).toBe("not_configured");
      expect(market?.provenance).toBe("fixture");
      expect(market?.purpose).toMatch(/Alpaca/);
      expect(market?.fallbackReason ?? "").not.toMatch(/cut/i);
      expect(rows.find((row) => row.name === "fhfa")?.status).toBe("not_configured");
    } finally {
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("does not post a fixture transfer or ledger fixture activity", async () => {
    delete (globalThis as Record<string, unknown>)[ADAPTER_KEY];
    process.env.LIQUIDITY_PROVIDER_MODE = "fixture";
    const result = await transferOnce({
      fromProviderAccountId: "fixture-alex-checking",
      toProviderAccountId: "fixture-alex-savings",
      amountCents: 100,
      idempotencyKey: "idem-fixture-transfer",
      description: "Fixture transfer",
    });
    expect(result.status).not.toBe("posted");
    expect(transferEnablesExecution(result)).toBe(false);
    expect(
      transferEnablesExecution({
        status: "posted",
        provenance: "live",
        providerReference: "sandbox-ref",
      }),
    ).toBe(true);
    expect(
      transferEnablesExecution({
        status: "unknown",
        provenance: "live",
        providerReference: "sandbox-ref",
      }),
    ).toBe(false);
    expect(
      transferEnablesExecution({
        status: "posted",
        provenance: "fixture",
        providerReference: "sandbox-ref",
      }),
    ).toBe(false);

    const ledger = await ledgerFromActivity({
      personaId: "alex",
      accountId: "alex-checking",
      providerAccountId: "fixture-alex-checking",
      accountKind: "checking",
    });
    expect(ledger.applied).toBe(false);
    expect(ledger.transactions).toEqual([]);
    expect(ledger.provenance).toBe("fixture");

    let calls = 0;
    const key = `idem-unknown-${Date.now()}`;
    const fake = {
      transfer: async () => {
        calls += 1;
        return { status: "unknown" as const, provenance: "live" as const, fallbackReason: "lost" };
      },
    };
    await transferOnce(
      {
        fromProviderAccountId: "a",
        toProviderAccountId: "b",
        amountCents: 100,
        idempotencyKey: key,
        description: "Lost",
      },
      fake,
    );
    await transferOnce(
      {
        fromProviderAccountId: "a",
        toProviderAccountId: "b",
        amountCents: 100,
        idempotencyKey: key,
        description: "Lost",
      },
      fake,
    );
    expect(calls).toBe(1);
  });
});
