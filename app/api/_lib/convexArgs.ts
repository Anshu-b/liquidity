/**
 * @module
 * Shared Convex call adapters.
 */
import { ConvexError } from "convex/values";
import type { FundingPlan } from "@/lib/contracts";
import type { DailyForecast } from "@/lib/contracts";
import { GatewayCallError, type GatewayDenial } from "@/lib/api/gateway";

/**
 * Reads a denial object Convex returned instead of throwing.
 *
 * @param value - Mutation result.
 * @returns The denial, or null when the result is a success or something else.
 * Side effects: none.
 */
export function asDenial(value: unknown): GatewayDenial | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as { ok?: unknown; code?: unknown; message?: unknown; auditEventId?: unknown };
  if (row.ok !== false || typeof row.message !== "string" || typeof row.code !== "string") {
    return null;
  }
  if (!isCode(row.code)) return null;
  return {
    ok: false,
    code: row.code,
    message: row.message,
    ...(typeof row.auditEventId === "string" ? { auditEventId: row.auditEventId } : {}),
  };
}

/**
 * Turns a thrown Convex error into a gateway error.
 *
 * @param error - Rejection from a query or a transport failure.
 * @returns Never.
 * @throws GatewayCallError. The message is the Convex message when it is a known code,
 *   otherwise a fixed sentence that does not include the token.
 * Side effects: none.
 */
export function rethrowGateway(error: unknown): never {
  if (error instanceof GatewayCallError) throw error;
  const data =
    error instanceof ConvexError ? (error.data as { code?: unknown; message?: unknown }) : null;
  const code = typeof data?.code === "string" ? data.code : null;
  const message = typeof data?.message === "string" ? data.message : "Session token is not valid.";
  if (isCode(code)) throw new GatewayCallError(code, message);
  const text = error instanceof Error ? error.message : "";
  if (text.includes("Could not find public function")) {
    throw new GatewayCallError(
      "PROVIDER_UNAVAILABLE",
      "Convex functions are not available on this deployment.",
    );
  }
  throw new GatewayCallError("PROVIDER_UNAVAILABLE", "The demo service could not reach its store.");
}

/**
 * Maps a contract plan onto the Convex `storedPlan` validator.
 * The contract id becomes `planId`. Optional action fields that are undefined are omitted.
 *
 * @param plan - Engine plan. Money is integer cents.
 * @param forecast - Daily rows stored on this plan. Pass the real forecast for the selected plan.
 * @returns The mutation argument.
 * Side effects: none.
 */
export function toStoredPlan(plan: FundingPlan, forecast: DailyForecast[]) {
  return {
    planId: plan.id,
    personaId: plan.personaId,
    version: plan.version,
    asOfDate: plan.asOfDate,
    obligationIds: [...plan.obligationIds],
    actions: plan.actions.map(cleanAction),
    status: plan.status,
    estimatedCostCents: plan.estimatedCostCents,
    costBreakdown: plan.costBreakdown,
    riskFlags: [...plan.riskFlags],
    explanationFacts: [...plan.explanationFacts],
    assumptionIds: [...plan.assumptionIds],
    forecastHash: plan.forecastHash,
    forecast,
    createdAt: plan.createdAt,
    contractSchemaVersion: plan.contractSchemaVersion,
  };
}

function cleanAction(action: FundingPlan["actions"][number]) {
  return {
    id: action.id,
    kind: action.kind,
    sourceId: action.sourceId,
    amountCents: action.amountCents,
    effectiveOn: action.effectiveOn,
    expectedSettlementOn: action.expectedSettlementOn,
    approvalRequired: action.approvalRequired,
    scenarioOnly: action.scenarioOnly,
    ...(action.destinationId ? { destinationId: action.destinationId } : {}),
    ...(action.facilityId ? { facilityId: action.facilityId } : {}),
  };
}

function isCode(value: unknown): value is GatewayDenial["code"] {
  return (
    value === "UNAUTHENTICATED" ||
    value === "FORBIDDEN" ||
    value === "STALE_VERSION" ||
    value === "STALE_SNAPSHOT" ||
    value === "INVALID_INPUT" ||
    value === "RATE_LIMITED" ||
    value === "POLICY_ASSET_PROTECTED" ||
    value === "POLICY_MIN_HOLDING" ||
    value === "POLICY_AMBIGUOUS_ASSET" ||
    value === "POLICY_CONFIRMATION_REQUIRED"
  );
}
