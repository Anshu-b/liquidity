/**
 * @module
 * Read-only purchase impact for one demo session.
 *
 * Loads nothing by itself. The route passes a workspace it already read.
 * The evaluator and `toPurchaseImpactResult` produce the body. Nothing is stored.
 */
import type { GatewayWorkspace } from "@/lib/api/gateway";
import type { PurchaseImpactRequest, PurchaseImpactResult } from "@/lib/contracts";
import { evaluateScenarioImpact, FinanceError, toPurchaseImpactResult } from "@/lib/finance";
import { snapshotFromWorkspace, takePreviewSlot } from "@/app/api/_lib/scenarioPreview";
import { RouteFailure } from "@/app/api/_lib/http";

const stampsBySession = new Map<string, number[]>();

/**
 * Counts one accepted purchase preview against the session window.
 *
 * @param sessionId - Demo session. The bearer token is not the key.
 * @param now - Current timestamp in milliseconds.
 * @returns Nothing when this call is inside 30 previews per 10 seconds.
 * @throws RouteFailure `RATE_LIMITED` when the window is full.
 * Side effects: updates an in-memory stamp list. Does not write the workspace.
 */
export function takePurchaseImpactSlot(sessionId: string, now: number): void {
  const slot = takePreviewSlot(stampsBySession.get(sessionId) ?? [], now);
  stampsBySession.set(sessionId, slot.stamps);
  if (!slot.allowed) {
    throw new RouteFailure(
      "RATE_LIMITED",
      "Too many purchase previews. Wait a moment and try again.",
    );
  }
}

/**
 * Builds a purchase-impact body from a workspace read.
 *
 * @param workspace - Session snapshot. Balances are cents. Recorded scenario events are applied here.
 * @param request - Validated draft. `paymentMethod` omitted does not move cash.
 * @param requestId - HTTP request id, 8 to 200 characters. It is not part of `scenarioHash`.
 * @returns A `PurchaseImpactResult`. Forecast rows are the engine's, capped at 120 by the mapper.
 * @throws RouteFailure `INVALID_INPUT` when the draft date or the assembled body is outside the contract.
 * Side effects: none.
 */
export function runPurchaseImpact(
  workspace: GatewayWorkspace,
  request: PurchaseImpactRequest,
  requestId: string,
): PurchaseImpactResult {
  const snapshot = snapshotFromWorkspace(workspace, 60, 60);
  try {
    const impact = evaluateScenarioImpact(
      snapshot,
      [
        {
          type: "purchase",
          purchase: request.purchase,
          ...(request.paymentMethod ? { paymentMethod: request.paymentMethod } : {}),
        },
      ],
      workspace.snapshot.policies,
      workspace.snapshot.persona.asOfDate,
    );
    return toPurchaseImpactResult(impact, requestId);
  } catch (error) {
    if (error instanceof FinanceError && error.code === "invalid_scenario") {
      throw new RouteFailure("INVALID_INPUT", error.message);
    }
    throw error;
  }
}
