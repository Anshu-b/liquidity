/**
 * @module
 * Denied approval, stale-plan gateway denial, and a read-only activity feed.
 */
import { describe, expect, it } from "vitest";
import { performWorkAction } from "@/app/api/_lib/actions";
import { pageActivity } from "@/app/api/_lib/activityFeed";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { GatewayCallError, type ConvexGateway, type GatewaySession } from "@/lib/api/gateway";

async function openAlex(gateway: ConvexGateway): Promise<GatewaySession> {
  const created = await gateway.createSession("alex");
  if (!created.ok) throw new Error(created.message);
  return { sessionId: created.sessionId, sessionToken: created.sessionToken };
}

describe("activity audit", () => {
  it("records an approval rejection and does not write when the feed is read", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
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
    const current = await gateway.getWorkspace(session);
    const work = current.snapshot.workItems.find((item) => item.planId === plan.plan.id);
    expect(work?.state).toBe("PROPOSED");
    if (!work) return;
    const rejected = await performWorkAction(gateway, session, {
      workItemId: work.id,
      action: "reject",
      expectedSnapshotVersion: current.snapshot.snapshotVersion,
      idempotencyKey: "reject-activity-audit",
      reason: "Not this plan",
    });
    expect(rejected.state).toBe("REJECTED");
    const sources = await gateway.listActivitySources(session);
    const page = pageActivity(sources, { limit: 100 });
    const row = page.events.find(
      (event) => event.eventType === "work_transition" && event.details.command === "reject",
    );
    expect(row?.title).toBe("Approval rejected");
    expect(row?.actor).toBe("user");
    expect(row?.allowed).toBe(true);
    const again = await gateway.listActivitySources(session);
    expect(again.audits.length).toBe(sources.audits.length);
    expect(again.runs.length).toBe(sources.runs.length);
  });

  it("writes a gateway denial when a stale plan is approved", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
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
    const current = await gateway.getWorkspace(session);
    const work = current.snapshot.workItems.find((item) => item.planId === plan.plan.id);
    if (!work) throw new Error("Expected a proposed work item.");
    const injected = await gateway.injectScenario(
      session,
      current.snapshot.snapshotVersion,
      "payroll_delayed",
    );
    if (!injected.ok) throw new Error(injected.message);
    await expect(
      performWorkAction(gateway, session, {
        workItemId: work.id,
        action: "approve",
        expectedSnapshotVersion: current.snapshot.snapshotVersion,
        idempotencyKey: "approve-stale-activity",
      }),
    ).rejects.toBeInstanceOf(GatewayCallError);
    const sources = await gateway.listActivitySources(session);
    const page = pageActivity(sources, { limit: 100 });
    const denied = page.events.find(
      (event) =>
        event.eventType === "work_transition_denied" && event.reasonCode === "STALE_VERSION",
    );
    expect(denied?.allowed).toBe(false);
    expect(denied?.tone).toBe("denied");
    expect(denied?.title).toBe("Gateway denied a stale plan");
    // The stored actor is the user who sent the stale approve. The gateway denial is the title, tone, and allowed flag.
  });

  it("shows CREAO pending and failed runs without a completed title", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    const started = await gateway.startProviderRun(session, {
      provider: "creao",
      operation: "startRecovery",
      requestId: "req_activity_creao",
    });
    if (!started.ok) throw new Error(started.message);
    const pendingSources = await gateway.listActivitySources(session);
    const pending = pageActivity(pendingSources, { limit: 100 });
    const pendingRow = pending.events.find(
      (event) => event.providerRunId === started.providerRunId,
    );
    expect(pendingRow?.tone).toBe("pending");
    expect(pendingRow?.title).toBe("CREAO run pending");
    expect(pending.events.some((event) => event.title === "CREAO run completed")).toBe(false);

    const finished = await gateway.finishProviderRun(session, {
      providerRunId: started.providerRunId,
      status: "failed",
      errorCode: "CREAO_FAILED",
      externalReference: "creao-run-activity-1",
    });
    if (!finished.ok) throw new Error(finished.message);
    const failedSources = await gateway.listActivitySources(session);
    const failed = pageActivity(failedSources, { limit: 100 });
    const failedRow = failed.events.find(
      (event) =>
        event.providerRunId === started.providerRunId &&
        event.eventType === "provider_run_finished",
    );
    expect(failedRow?.tone).toBe("failed");
    expect(failedRow?.title).toBe("CREAO run failed");
    expect(failedRow?.externalReference).toBe("creao-run-activity-1");
    expect(failedRow?.providerStatus).toBe("failed");
    expect(failed.events.some((event) => event.title === "CREAO run completed")).toBe(false);
    expect(JSON.stringify(failed)).not.toContain("result.text");
    const reread = await gateway.listActivitySources(session);
    expect(reread.audits.length).toBe(failedSources.audits.length);
  });
});
