import { describe, expect, it } from "vitest";
import { defineTestApp } from "convex-test";
import { ConvexError } from "convex/values";
import schema from "@/convex/schema";
import * as actions from "@/convex/actions";
import * as audit from "@/convex/audit";
import * as personas from "@/convex/personas";
import * as plans from "@/convex/plans";
import * as providers from "@/convex/providers";
import * as scenarios from "@/convex/scenarios";
import * as sessions from "@/convex/sessions";
import * as workspace from "@/convex/workspace";

const { api, createTest } = defineTestApp({ schema }).defineModules({
  actions,
  audit,
  personas,
  plans,
  providers,
  scenarios,
  sessions,
  workspace,
});

const plan = {
  planId: "plan-alex-1",
  personaId: "alex",
  version: 1,
  asOfDate: "2026-10-24",
  obligationIds: ["alex-rent"],
  actions: [
    {
      id: "act-1",
      kind: "savings_transfer" as const,
      sourceId: "alex-savings",
      destinationId: "alex-checking",
      amountCents: 62500,
      effectiveOn: "2026-10-27",
      expectedSettlementOn: "2026-10-28",
      approvalRequired: true,
      scenarioOnly: true,
    },
  ],
  status: "needs_approval" as const,
  estimatedCostCents: 0,
  costBreakdown: { fees: 0 },
  riskFlags: ["conditional_income"],
  explanationFacts: ["Top-up is 62500 cents."],
  assumptionIds: ["scenario"],
  forecastHash: "hash-1",
  forecast: [
    {
      date: "2026-10-24",
      checkingClosingCents: 180000,
      savingsClosingCents: 600000,
      protectedClosingCents: 180000,
      conditionalClosingCents: 180000,
      events: [],
      policyBreaches: [],
    },
  ],
  createdAt: "2026-10-24T00:00:00.000Z",
  contractSchemaVersion: "2026-10-24.1",
};

describe("convex functions without a deployment", () => {
  it("round-trips a session token and hides the other session", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "alex" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.sessionToken).toHaveLength(64);
    expect(created.snapshotVersion).toBe(1);

    const read = await t.query(api.sessions.readDemoSession, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    expect(read).toMatchObject({ personaId: "alex", snapshotVersion: 1 });

    await expect(
      t.query(api.sessions.readDemoSession, {
        sessionId: created.sessionId,
        sessionToken: "f".repeat(64),
      }),
    ).rejects.toBeInstanceOf(ConvexError);

    const other = await t.mutation(api.sessions.createDemoSession, { personaId: "jordan" });
    if (!other.ok) throw new Error("second session failed");
    const alexWorkspace = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    const jordanWorkspace = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: other.sessionId,
      sessionToken: other.sessionToken,
    });
    expect(alexWorkspace.accounts.map((account) => account.id)).toContain("alex-checking");
    expect(jordanWorkspace.accounts.map((account) => account.id)).not.toContain("alex-checking");
    expect(alexWorkspace.accounts[0].executionEnabled).toBe(false);
    expect(alexWorkspace.auditChainIntact).toBe(true);
    await expect(
      t.query(api.workspace.getWorkspaceSnapshot, {
        sessionId: created.sessionId,
        sessionToken: other.sessionToken,
      }),
    ).rejects.toBeInstanceOf(ConvexError);
  });

  it("rejects a stale plan write and keeps the checking balance", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "alex" });
    if (!created.ok) throw new Error("create failed");
    const denied = await t.mutation(api.plans.storeFundingPlan, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 0,
      plan,
    });
    expect(denied).toMatchObject({ ok: false, code: "STALE_VERSION" });
    expect(denied.auditEventId).toEqual(expect.any(String));
    const snapshot = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    const checking = snapshot.accounts.find((account) => account.id === "alex-checking");
    expect(checking?.balanceCents).toBe(180000);
    expect(snapshot.currentPlan).toBeNull();
    expect(snapshot.auditChainIntact).toBe(true);

    const stored = await t.mutation(api.plans.storeFundingPlan, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 1,
      plan,
    });
    expect(stored).toMatchObject({ ok: true, planId: "plan-alex-1", snapshotVersion: 1 });
    const after = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    expect(after.currentPlan?.id).toBe("plan-alex-1");
    expect(after.forecast[0]?.checkingClosingCents).toBe(180000);
  });

  it("resets to the seed, bumps the version, and ignores a stale reset", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "alex" });
    if (!created.ok) throw new Error("create failed");
    const stale = await t.mutation(api.sessions.resetDemoSession, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 0,
    });
    expect(stale).toMatchObject({ ok: false, code: "STALE_VERSION" });
    const reset = await t.mutation(api.sessions.resetDemoSession, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 1,
    });
    expect(reset).toMatchObject({ ok: true, snapshotVersion: 2 });
    const snapshot = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    const checking = snapshot.accounts.find((account) => account.id === "alex-checking");
    expect(checking?.balanceCents).toBe(180000);
    expect(snapshot.snapshotVersion).toBe(2);
    expect(snapshot.auditChainIntact).toBe(true);
  });

  it("audits an illegal transition and applies a legal one", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "alex" });
    if (!created.ok) throw new Error("create failed");
    const auth = {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 1,
    };
    const item = await t.mutation(api.actions.createWorkItem, {
      ...auth,
      title: "Fund rent",
      obligationIds: ["alex-rent"],
    });
    expect(item).toMatchObject({ ok: true, state: "NEW" });
    if (!item.ok) return;
    const denied = await t.mutation(api.actions.transitionWorkItem, {
      ...auth,
      workItemId: item.workItemId,
      command: "approve",
      actor: "user",
      origin: "browser",
      idempotencyKey: "idem-approve-1",
    });
    expect(denied).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const proposed = await t.mutation(api.actions.transitionWorkItem, {
      ...auth,
      workItemId: item.workItemId,
      command: "propose",
      actor: "system",
      origin: "gateway",
      idempotencyKey: "idem-propose-1",
    });
    expect(proposed).toMatchObject({ ok: true, state: "PROPOSED" });
    const replay = await t.mutation(api.actions.transitionWorkItem, {
      ...auth,
      workItemId: item.workItemId,
      command: "propose",
      actor: "system",
      origin: "gateway",
      idempotencyKey: "idem-propose-1",
    });
    expect(replay).toMatchObject({ ok: true, state: "PROPOSED", idempotentReplay: true });
    const listed = await t.query(api.audit.listAuditEvents, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    expect(listed.chainIntact).toBe(true);
    expect(
      listed.events.some(
        (event) => event.allowed === false && event.reasonCode === "ILLEGAL_TRANSITION",
      ),
    ).toBe(true);
    const live = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    expect(live.workItems.map((work) => work.state)).toContain("PROPOSED");
  });

  it("rejects Jordan payroll, records a Nessie run, and invalidates on a market drop", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "jordan" });
    if (!created.ok) throw new Error("create failed");
    const auth = {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      expectedSnapshotVersion: 1,
    };
    const payroll = await t.mutation(api.scenarios.injectScenarioEvent, {
      ...auth,
      event: "payroll_delayed",
    });
    expect(payroll).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    const started = await t.mutation(api.providers.startProviderRun, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      provider: "nessie",
      operation: "transfer",
      requestId: "req-nessie-1",
    });
    expect(started).toMatchObject({ ok: true, status: "pending" });
    if (!started.ok) return;
    const finished = await t.mutation(api.providers.finishProviderRun, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
      providerRunId: started.providerRunId,
      status: "completed",
      externalReference: "nessie-sandbox-ref",
    });
    expect(finished).toMatchObject({ ok: true, status: "completed" });
    const drop = await t.mutation(api.scenarios.injectScenarioEvent, {
      ...auth,
      event: "market_drop_25pct",
    });
    expect(drop).toMatchObject({ ok: true, snapshotVersion: 2 });
    const snapshot = await t.query(api.workspace.getWorkspaceSnapshot, {
      sessionId: created.sessionId,
      sessionToken: created.sessionToken,
    });
    expect(snapshot.scenarioEvents).toHaveLength(1);
    expect(snapshot.providerStatuses.find((status) => status.name === "nessie")).toMatchObject({
      status: "connected",
      liveCallVerified: true,
    });
    expect(snapshot.providerStatuses.find((status) => status.name === "claude")?.status).toBe(
      "not_configured",
    );
  });

  it("keeps a live recovery result when a later write is a fixture or an email", async () => {
    const t = createTest();
    const created = await t.mutation(api.sessions.createDemoSession, { personaId: "alex" });
    if (!created.ok) throw new Error("create failed");
    const auth = { sessionId: created.sessionId, sessionToken: created.sessionToken };
    const live = await t.mutation(api.providers.saveRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-cache-1",
      providerRunId: "provider-run-1",
      status: "completed",
      provenance: "live",
      evidenceRefs: ["payroll-delayed"],
      failureCause: "Payroll was delayed.",
      comparison: "Waiting misses the date.",
      proposal: "Recompute the savings candidate.",
      evidence: ["payroll-delayed"],
      nextQuestion: "Recompute now?",
      proposedCandidateId: "checking-then-savings",
      recommendedCandidateId: "checking-then-savings",
      recommendationSource: "creao",
    });
    expect(live).toMatchObject({ ok: true, kept: false });
    const emailed = await t.mutation(api.providers.saveRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-cache-1",
      providerRunId: "provider-run-1",
      status: "completed",
      provenance: "live",
      evidenceRefs: [],
      analysis: "owner@example.com",
    });
    expect(emailed).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    const fixture = await t.mutation(api.providers.saveRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-cache-1",
      providerRunId: "provider-run-1",
      status: "failed",
      provenance: "fixture",
      evidenceRefs: [],
      fallbackReason: "degraded: CREAO completed without a Recovery Investigator proposal",
    });
    expect(fixture).toMatchObject({ ok: true, kept: true });
    const read = await t.query(api.providers.readRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-cache-1",
    });
    expect(read.result).toMatchObject({
      status: "completed",
      provenance: "live",
      failureCause: "Payroll was delayed.",
      proposedCandidateId: "checking-then-savings",
      recommendedCandidateId: "checking-then-savings",
      recommendationSource: "creao",
    });
    expect(JSON.stringify(read)).not.toContain("example.com");
    const engine = await t.mutation(api.providers.saveRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-engine-1",
      providerRunId: "provider-run-1",
      status: "completed",
      provenance: "live",
      evidenceRefs: ["payroll-delayed"],
      failureCause: "Payroll was delayed.",
      comparison: "Waiting misses the date.",
      proposal: "Recompute the savings candidate.",
      evidence: ["payroll-delayed"],
      nextQuestion: "Recompute now?",
      recommendedCandidateId: "checking-then-savings",
      recommendationSource: "engine",
    });
    expect(engine).toMatchObject({ ok: true, kept: false });
    const engineRead = await t.query(api.providers.readRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-engine-1",
    });
    expect(engineRead.result).toMatchObject({
      recommendationSource: "engine",
      recommendedCandidateId: "checking-then-savings",
    });
    expect(engineRead.result?.proposedCandidateId).toBeUndefined();
    const mismatched = await t.mutation(api.providers.saveRecoveryResult, {
      ...auth,
      recoveryRunId: "creao-mismatch-1",
      providerRunId: "provider-run-1",
      status: "completed",
      provenance: "live",
      evidenceRefs: [],
      proposedCandidateId: "checking-then-savings",
      recommendedCandidateId: "checking-then-savings",
      recommendationSource: "engine",
    });
    expect(mismatched).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  });
});
