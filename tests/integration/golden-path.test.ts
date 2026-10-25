import { describe, expect, it } from "vitest";
import { performWorkAction } from "@/app/api/_lib/actions";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { GatewayCallError, type ConvexGateway, type GatewaySession } from "@/lib/api/gateway";
import type { FundingPlan } from "@/lib/contracts";

function savings(plan: FundingPlan): number {
  return plan.actions
    .filter((action) => action.kind === "savings_transfer")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

async function openAlex(gateway: ConvexGateway): Promise<GatewaySession> {
  const created = await gateway.createSession("alex");
  if (!created.ok) throw new Error(created.message);
  return { sessionId: created.sessionId, sessionToken: created.sessionToken };
}

describe("engine golden path through the memory gateway", () => {
  it("moves Alex from $1,519 to $3,709, approves, and withholds execution", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const session = await openAlex(gateway);
    const workspace = await gateway.getWorkspace(session);
    const obligationIds = workspace.snapshot.obligations.map((row) => row.id);
    const onTime = await recomputePlan(
      gateway,
      session,
      {
        obligationIds,
        horizonDays: 60,
        expectedSnapshotVersion: workspace.snapshot.snapshotVersion,
      },
      null,
    );
    expect(savings(onTime.plan)).toBe(151_900);
    expect(onTime.plan.explanationFacts).toContain("safe_to_spend_cents=29100");
    expect(onTime.plan.version).toBe(1);

    const injected = await gateway.injectScenario(
      session,
      onTime.snapshotVersion,
      "payroll_delayed",
    );
    if (!injected.ok) throw new Error(injected.message);
    const delayed = await recomputePlan(
      gateway,
      session,
      {
        obligationIds,
        horizonDays: 60,
        expectedSnapshotVersion: injected.snapshotVersion,
      },
      null,
    );
    expect(savings(delayed.plan)).toBe(370_900);
    expect(delayed.plan.version).toBe(2);

    const afterPlan = await gateway.getWorkspace(session);
    const work = afterPlan.snapshot.workItems.find((item) => item.planId === delayed.plan.id);
    expect(work?.state).toBe("PROPOSED");
    if (!work) return;

    await expect(
      performWorkAction(gateway, session, {
        workItemId: work.id,
        action: "execute",
        expectedSnapshotVersion: afterPlan.snapshot.snapshotVersion,
        idempotencyKey: "execute-browser-should-fail",
      }),
    ).rejects.toBeInstanceOf(GatewayCallError);

    const approved = await performWorkAction(gateway, session, {
      workItemId: work.id,
      action: "approve",
      expectedSnapshotVersion: afterPlan.snapshot.snapshotVersion,
      idempotencyKey: `approve-${delayed.plan.id}-sv${afterPlan.snapshot.snapshotVersion}`.slice(
        0,
        200,
      ),
    });
    expect(approved.state).toBe("APPROVED");
    const audited = await gateway.getWorkspace(session);
    const titles = audited.snapshot.auditEvents.map((event) => event.reasonCode);
    expect(titles).toContain("NESSIE_NOT_CONFIGURED");
    expect(audited.snapshot.workItems.find((item) => item.id === work.id)?.state).toBe("APPROVED");
    expect(audited.snapshot.workItems.some((item) => item.state === "POSTED")).toBe(false);
  });

  it("prices Ishayu's chosen plan at the securities-line interest", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const created = await gateway.createSession("jordan");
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
      0,
    );
    expect(plan.plan.estimatedCostCents).toBe(187_397);
  });
});
