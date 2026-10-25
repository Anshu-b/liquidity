/**
 * Incident packet for CREAO. Approved ids are ranked plans that pass sale guardrails.
 */
import { describe, expect, it } from "vitest";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";
import { recomputePlan } from "@/app/api/_lib/planning";
import { buildRecoveryPacket, idsPassingGuardrails } from "@/app/api/_lib/recoveryPacket";
import {
  assetPolicySchema,
  type AssetPolicy,
  type FundingPlan,
  type Holding,
} from "@/lib/contracts";
import { saleLegsFromActions, validateSaleLegs } from "@/lib/finance";

const CREATED_AT = "2026-10-24T00:00:00.000Z";

describe("buildRecoveryPacket", () => {
  it("approves ranked candidates and describes a payroll delay", async () => {
    const gateway = createMemoryGateway({ isolated: true });
    const created = await gateway.createSession("alex");
    if (!created.ok) throw new Error(created.message);
    const session = { sessionId: created.sessionId, sessionToken: created.sessionToken };
    const before = await gateway.getWorkspace(session);
    const injected = await gateway.injectScenario(
      session,
      before.snapshot.snapshotVersion,
      "payroll_delayed",
    );
    expect(injected.ok).toBe(true);
    const delayedWorkspace = await gateway.getWorkspace(session);
    const delayed = await recomputePlan(
      gateway,
      session,
      {
        obligationIds: delayedWorkspace.snapshot.obligations.map((row) => row.id),
        horizonDays: 60,
        expectedSnapshotVersion: delayedWorkspace.snapshot.snapshotVersion,
      },
      null,
    );
    const workspace = await gateway.getWorkspace(session);
    const packet = buildRecoveryPacket(workspace, "work-alex-1");
    expect(packet.approvedCandidateIds.length).toBeGreaterThan(0);
    expect(packet.approvedCandidateIds).toContain(delayed.plan.id);
    const reasons = packet.infeasibilityReasons.join("\n");
    expect(reasons).toContain("payroll_delayed");
    expect(reasons).toContain("safe to spend before");
    expect(reasons).toContain("after");
    expect(reasons).toContain("obligations");
    expect(reasons).toContain("actions before");
    expect(reasons).not.toMatch(/@/);

    const holding = workspace.snapshot.holdings.find((row) => row.lots.length > 0);
    expect(holding).toBeDefined();
    if (!holding) return;
    const sale = salePlan(delayed.plan, holding);
    const policy = neverSell(holding);
    const legs = saleLegsFromActions(sale.actions, workspace.snapshot.holdings);
    expect(legs.unverifiedHoldingIds).toEqual([]);
    expect(validateSaleLegs(legs.legs, workspace.snapshot.holdings, [policy]).ok).toBe(false);
    const ids = idsPassingGuardrails([delayed.plan, sale], workspace.snapshot.holdings, [policy]);
    expect(ids).toContain(delayed.plan.id);
    expect(ids).not.toContain(sale.id);
  });
});

/**
 * @param plan - A feasible cash plan used as the field template.
 * @param holding - Holding whose first lot is sold for one unit of proceeds.
 * @returns A plan whose only action is that sale.
 * Side effects: none.
 */
function salePlan(plan: FundingPlan, holding: Holding): FundingPlan {
  const lot = holding.lots[0];
  if (!lot) throw new Error("holding has no lot");
  return {
    ...plan,
    id: "sale-plan",
    actions: [
      {
        id: "act-sell",
        kind: "sell_security",
        sourceId: lot.id,
        destinationId: "alex-checking",
        amountCents: holding.unitPriceCents,
        effectiveOn: plan.asOfDate,
        expectedSettlementOn: plan.asOfDate,
        approvalRequired: true,
        scenarioOnly: true,
      },
    ],
  };
}

/**
 * @param holding - Holding the policy names. The key is the canonical equity key.
 * @returns A confirmed never-sell policy.
 * Side effects: none.
 */
function neverSell(holding: Holding): AssetPolicy {
  return assetPolicySchema.parse({
    id: "policy-never-fund",
    sessionId: "sess-packet",
    scope: "all_accounts",
    instrumentKey: "US_EQUITY:SCN-FUND",
    instrumentKind: holding.assetKind,
    rule: "never_sell",
    collateralDisposition: "exclude",
    enabled: true,
    createdBy: "user",
    confirmedAt: CREATED_AT,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    version: 1,
  });
}
