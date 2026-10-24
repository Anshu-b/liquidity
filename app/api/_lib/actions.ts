/**
 * @module
 * Browser work-item actions.
 *
 * `execute` is refused here, before Convex, so a browser cannot move money.
 * Approve records the user transition and then a note that execution was
 * withheld because Nessie is not configured. Nothing is marked posted.
 */
import type { WorkActionRequest, WorkActionResponse } from "@/lib/contracts";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";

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
