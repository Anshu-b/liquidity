/**
 * @module
 * Asset-policy orchestration for the Next routes.
 *
 * Convex stores the rows. This module checks the feature flag, resolves the
 * holding, and calls the gateway. It does not move money.
 */
import type {
  AssetPolicyDraftResponse,
  AssetPolicyMutationResponse,
  ConfirmAssetPolicyRequest,
  DeleteAssetPolicyRequest,
  ListAssetPoliciesResponse,
  PatchAssetPolicyRequest,
} from "@/lib/contracts";
import {
  assetPolicySchema,
  confirmAssetPolicyRequestSchema,
  createAssetPolicyDraftRequestSchema,
  deleteAssetPolicyRequestSchema,
  listAssetPoliciesResponseSchema,
  patchAssetPolicyRequestSchema,
} from "@/lib/contracts";
import { getEffectiveAssetRestrictions } from "@/lib/finance";
import type { ConvexGateway, GatewayDenial, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { assetPoliciesEnabled, policyDraftExpiresAt } from "@/lib/policies/feature";
import { resolveDraft } from "@/lib/policies/resolve";
import { RouteFailure } from "@/app/api/_lib/http";

type Listed = Omit<ListAssetPoliciesResponse, "requestId">;
type Mutated = Omit<AssetPolicyMutationResponse, "requestId">;

/**
 * Lists confirmed restrictions and the merged caps.
 *
 * @param gateway - Memory or HTTP gateway.
 * @param session - Cookie session.
 * @returns Policies and effective caps. Soft-deleted rows are omitted.
 *   When the feature flag is off, the effective caps are computed from an empty list.
 * @throws GatewayCallError when the session token fails.
 * Side effects: one query.
 */
export async function listPolicies(
  gateway: ConvexGateway,
  session: GatewaySession,
): Promise<Listed> {
  const listed = await gateway.listAssetPolicies(session);
  if (!listed.ok) throw new GatewayCallError(listed.code, listed.message);
  const workspace = await gateway.getWorkspace(session);
  const policies = assetPoliciesEnabled() ? listed.policies : [];
  const effectiveRestrictions = getEffectiveAssetRestrictions(
    { holdings: workspace.snapshot.holdings },
    policies,
  );
  return listAssetPoliciesResponseSchema.omit({ requestId: true }).parse({
    policies,
    effectiveRestrictions,
    snapshotVersion: listed.snapshotVersion,
  });
}

/**
 * Persists a draft. Does not confirm it.
 *
 * @param gateway - Memory or HTTP gateway.
 * @param session - Cookie session.
 * @param payload - Untrusted JSON.
 * @returns The draft id and the proposal. The policy is not saved.
 * @throws RouteFailure `INVALID_INPUT` or `POLICY_AMBIGUOUS_ASSET` when the holding does not resolve.
 * @throws GatewayCallError `STALE_SNAPSHOT` when the counter moved.
 * @throws GatewayCallError `FORBIDDEN` when the feature flag is off.
 * Side effects: one draft row and one propose audit event.
 */
export async function createPolicyDraft(
  gateway: ConvexGateway,
  session: GatewaySession,
  payload: unknown,
): Promise<AssetPolicyDraftResponse> {
  requireEnabled();
  const request = parseBody(createAssetPolicyDraftRequestSchema, payload);
  const workspace = await gateway.getWorkspace(session);
  if (workspace.snapshot.snapshotVersion !== request.expectedSnapshotVersion) {
    throw new GatewayCallError("STALE_SNAPSHOT", "Snapshot version is stale.");
  }
  const resolved = resolveDraft(
    request,
    workspace.snapshot.holdings,
    workspace.snapshot.assetPolicies ?? [],
  );
  if (!resolved.ok) throw new RouteFailure(resolved.code, resolved.message);
  const expiresAt = policyDraftExpiresAt(Date.now());
  const created = await gateway.createAssetPolicyDraft(session, {
    expectedSnapshotVersion: request.expectedSnapshotVersion,
    intent: resolved.intent,
    proposedPolicy: resolved.proposal,
    matchedHoldingIds: resolved.matchedHoldingIds,
    exactUserText: resolved.exactUserText,
    expiresAt,
    ...(resolved.targetPolicyId ? { targetPolicyId: resolved.targetPolicyId } : {}),
  });
  if (!created.ok) throw new GatewayCallError(created.code, created.message);
  return {
    draftId: created.draft.id,
    proposedPolicy: created.draft.proposedPolicy,
    matchedHoldingIds: created.draft.matchedHoldingIds,
    expiresAt: created.draft.expiresAt,
    exactUserText: created.draft.exactUserText,
  };
}

/**
 * Confirms one draft and invalidates plans.
 *
 * @param gateway - Memory or HTTP gateway.
 * @param session - Cookie session.
 * @param payload - `{ draftId, expectedSnapshotVersion }`.
 * @returns The policy and the new counter. A repeat confirm is idempotent.
 * @throws GatewayCallError when Convex refuses the confirm.
 * Side effects: one policy mutation on the first success.
 */
export async function confirmPolicyDraft(
  gateway: ConvexGateway,
  session: GatewaySession,
  payload: unknown,
): Promise<Mutated> {
  requireEnabled();
  const request: ConfirmAssetPolicyRequest = parseBody(confirmAssetPolicyRequestSchema, payload);
  const confirmed = await gateway.confirmAssetPolicyDraft(session, request);
  if (!confirmed.ok) throw new GatewayCallError(confirmed.code, confirmed.message);
  return mutationBody(confirmed);
}

/**
 * Patches one policy. A relaxation requires `confirmRelaxation`.
 *
 * @param gateway - Memory or HTTP gateway.
 * @param session - Cookie session.
 * @param policyId - Contract policy id from the path.
 * @param payload - Narrow update plus the snapshot counter.
 * @returns The updated policy and the new counter.
 * @throws GatewayCallError `POLICY_CONFIRMATION_REQUIRED` when a looser change is not confirmed.
 * Side effects: one patch, plan invalidation, and an audit row.
 */
export async function patchPolicy(
  gateway: ConvexGateway,
  session: GatewaySession,
  policyId: string,
  payload: unknown,
): Promise<Mutated> {
  requireEnabled();
  const request: PatchAssetPolicyRequest = parseBody(patchAssetPolicyRequestSchema, payload);
  const patched = await gateway.patchAssetPolicy(session, {
    policyId,
    expectedSnapshotVersion: request.expectedSnapshotVersion,
    confirmRelaxation: request.confirmRelaxation,
    ...(request.updates.enabled !== undefined ? { enabled: request.updates.enabled } : {}),
    ...(request.updates.rule !== undefined ? { rule: request.updates.rule } : {}),
    ...(request.updates.minUnitsHeld !== undefined
      ? { minUnitsHeld: request.updates.minUnitsHeld }
      : {}),
    ...(request.updates.collateralDisposition !== undefined
      ? { collateralDisposition: request.updates.collateralDisposition }
      : {}),
  });
  if (!patched.ok) throw new GatewayCallError(patched.code, patched.message);
  return mutationBody(patched);
}

/**
 * Soft-deletes one policy after an explicit removal confirmation.
 *
 * @param gateway - Memory or HTTP gateway.
 * @param session - Cookie session.
 * @param policyId - Contract policy id from the path.
 * @param payload - Counter and `confirmRemoval: true`.
 * @returns The disabled policy and the new counter.
 * @throws GatewayCallError `POLICY_CONFIRMATION_REQUIRED` when removal is not confirmed.
 * Side effects: soft delete, plan invalidation, and an audit row.
 */
export async function removePolicy(
  gateway: ConvexGateway,
  session: GatewaySession,
  policyId: string,
  payload: unknown,
): Promise<Mutated> {
  requireEnabled();
  const request: DeleteAssetPolicyRequest = parseBody(deleteAssetPolicyRequestSchema, payload);
  const removed = await gateway.deleteAssetPolicy(session, { policyId, ...request });
  if (!removed.ok) throw new GatewayCallError(removed.code, removed.message);
  return mutationBody(removed);
}

function requireEnabled(): void {
  if (!assetPoliciesEnabled()) {
    throw new GatewayCallError("FORBIDDEN", "Asset policies are turned off.");
  }
}

function parseBody<T>(
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false } },
  payload: unknown,
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  return parsed.data;
}

function mutationBody(result: {
  policy: unknown;
  snapshotVersion: number;
  invalidatedPlanIds: string[];
  auditEventId: string;
  idempotentReplay: boolean;
}): Mutated {
  return {
    policy: assetPolicySchema.parse(result.policy),
    snapshotVersion: result.snapshotVersion,
    invalidatedPlanIds: result.invalidatedPlanIds,
    auditEventId: result.auditEventId,
    idempotentReplay: result.idempotentReplay,
  };
}

/** Keeps the denial type referenced so a future caller can forward it. */
export type PolicyDenial = GatewayDenial;
