/**
 * @module
 * Browser work-item actions.
 *
 * `execute` is refused here, before Convex, so a browser cannot move money.
 * Approve records the user transition and then a note that execution was
 * withheld because Nessie is not configured. Nothing is marked posted.
 */
import type { FundingAction, WorkActionRequest, WorkActionResponse } from "@/lib/contracts";
import { saleLegsFromActions, validateSaleLegs } from "@/lib/finance";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { assetPoliciesEnabled } from "@/lib/policies/feature";

/** Action response without the HTTP request id. */
export type ActionBody = Omit<WorkActionResponse, "requestId">;

/**
 * Applies one browser action.
 *
 * @param gateway - Convex gateway.
 * @param session - Cookie session. The actor is not taken from the body.
 * @param request - Work item, action, counter, and idempotency key.
 * @returns The resulting state and the audit id of the transition.
 * @throws GatewayCallError `FORBIDDEN` for `execute`, before any mutation.
 * @throws GatewayCallError when Convex denies the transition.
 * Side effects: one transition, and on approval a `note_execution_withheld` audit row.
 */
export async function performWorkAction(
  gateway: ConvexGateway,
  session: GatewaySession,
  request: WorkActionRequest,
): Promise<ActionBody> {
  if (request.action === "approve" || request.action === "execute") {
    await assertSaleAllowed(gateway, session, request.workItemId);
  }
  if (request.action === "execute") {
    throw new GatewayCallError("FORBIDDEN", "Browser-origin execute is not allowed.");
  }
  const transition = await gateway.transitionWorkItem(session, {
    expectedSnapshotVersion: request.expectedSnapshotVersion,
    workItemId: request.workItemId,
    command: request.action,
    actor: "user",
    origin: "browser",
    idempotencyKey: request.idempotencyKey,
    ...(request.reason ? { reason: request.reason } : {}),
  });
  if (!transition.ok) throw new GatewayCallError(transition.code, transition.message);
  if (
    request.action === "approve" &&
    transition.state === "APPROVED" &&
    !transition.idempotentReplay
  ) {
    const workspace = await gateway.getWorkspace(session);
    const planId = workspace.snapshot.currentPlan?.id;
    const note = await gateway.appendNote(session, {
      eventType: "note_execution_withheld",
      reasonCode: "NESSIE_NOT_CONFIGURED",
      evidenceRefs: planId ? [planId] : [],
      workItemId: request.workItemId,
    });
    if (!note.ok) throw new GatewayCallError(note.code, note.message);
  }
  return {
    workItemId: transition.workItemId,
    state: transition.state,
    auditEventId: transition.auditEventId,
  };
}

/**
 * Re-checks sale legs against the current restrictions before a transition.
 *
 * @param gateway - Convex gateway.
 * @param session - Cookie session.
 * @param workItemId - Work item the browser named.
 * @returns Nothing when the plan has no sale or no restrictions.
 * @throws GatewayCallError with the policy code when a leg is blocked. The work item does not move.
 *   A missing plan for a session that has restrictions fails closed.
 * Side effects: one denial audit row when a sale is refused.
 */
async function assertSaleAllowed(
  gateway: ConvexGateway,
  session: GatewaySession,
  workItemId: string,
): Promise<void> {
  if (!assetPoliciesEnabled()) return;
  const workspace = await gateway.getWorkspace(session);
  const policies = workspace.snapshot.assetPolicies ?? [];
  if (policies.length === 0) return;
  const work = workspace.snapshot.workItems.find((item) => item.id === workItemId);
  const planId = work?.planId;
  if (!planId) return;
  const actions = await actionsFor(gateway, session, planId, workspace.snapshot.currentPlan);
  if (actions === null) {
    await denySale(gateway, session, workItemId, "POLICY_ASSET_PROTECTED", [planId]);
    throw new GatewayCallError(
      "POLICY_ASSET_PROTECTED",
      "POLICY_ASSET_PROTECTED: the plan actions could not be loaded, so the sale was refused.",
    );
  }
  const rebuilt = saleLegsFromActions(actions, workspace.snapshot.holdings);
  if (rebuilt.unverifiedHoldingIds.length > 0) {
    await denySale(
      gateway,
      session,
      workItemId,
      "POLICY_ASSET_PROTECTED",
      rebuilt.unverifiedHoldingIds,
    );
    throw new GatewayCallError(
      "POLICY_ASSET_PROTECTED",
      "POLICY_ASSET_PROTECTED: a sale leg could not be matched to a verified holding.",
    );
  }
  const checked = validateSaleLegs(rebuilt.legs, workspace.snapshot.holdings, policies);
  const violation = checked.violations[0];
  if (!checked.ok && violation) {
    await denySale(gateway, session, workItemId, violation.code, [violation.holdingId]);
    throw new GatewayCallError(violation.code, violation.message);
  }
}

async function actionsFor(
  gateway: ConvexGateway,
  session: GatewaySession,
  planId: string,
  current: { id: string; actions: FundingAction[] } | null,
): Promise<FundingAction[] | null> {
  if (current?.id === planId) return current.actions;
  const stored = await gateway.readStoredPlan(session, planId);
  if (!stored.ok) throw new GatewayCallError(stored.code, stored.message);
  return stored.actions;
}

async function denySale(
  gateway: ConvexGateway,
  session: GatewaySession,
  workItemId: string,
  reasonCode: string,
  evidenceRefs: string[],
): Promise<void> {
  const recorded = await gateway.recordSaleDenial(session, {
    reasonCode,
    evidenceRefs,
    workItemId,
  });
  if (!recorded.ok) throw new GatewayCallError(recorded.code, recorded.message);
}
