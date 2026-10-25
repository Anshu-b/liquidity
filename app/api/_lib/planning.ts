/**
 * @module
 * Runs the finance engine and stores the result.
 *
 * `optimizeFunding` chooses the plan. Its `forecast` is the `DailyForecast[]`
 * from `projectDailyBalances`, including payment-date overrides. `assessSafeToSpend`
 * is called on the same input. The handler stamps a demo version and, for a
 * secured line, appends capacity tokens from `quoteExistingDraw`.
 */
import type {
  CreatePlanRequest,
  CreatePlanResponse,
  FundingPlan,
  WorkspaceSnapshot,
} from "@/lib/contracts";
import { annualRate, cents } from "@/lib/contracts";
import type { UnitRatio } from "@/lib/contracts";
import {
  applyRatioFloor,
  assessSafeToSpend,
  compareStrategyCandidates,
  optimizeFunding,
  quoteExistingDraw,
  type OptimizeInput,
} from "@/lib/finance";
import type { ConvexGateway, GatewaySession, GatewayWorkspace } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { assetPoliciesEnabled } from "@/lib/policies/feature";
import { applyScenarioEvents, EMERGENCY_OBLIGATION_ID } from "@/app/api/_lib/applyEvents";

/** A plan response without the HTTP request id. Money is integer cents. */
export type StoredPlanBody = Omit<CreatePlanResponse, "requestId">;

/**
 * Computes a plan for the session and stores it when the forecast hash is new.
 *
 * @param gateway - Convex gateway. Memory or HTTP.
 * @param session - Token material. Not logged.
 * @param request - Obligation ids, horizon days, counter, and optional floors or purchase.
 * @param stressHeader - `0` or `0.25` when the client sent the header. Null lets events decide.
 * @returns The contract plan body. `snapshotVersion` is the counter, not cents.
 * @throws GatewayCallError `STALE_VERSION` when the counter does not match.
 * @throws GatewayCallError `INVALID_INPUT` when Convex refuses the stored plan.
 * Side effects: may insert plan rows and a proposed work item.
 */
export async function recomputePlan(
  gateway: ConvexGateway,
  session: GatewaySession,
  request: CreatePlanRequest,
  stressHeader: 0 | 0.25 | null,
): Promise<StoredPlanBody> {
  const workspace = await gateway.getWorkspace(session);
  if (workspace.snapshot.snapshotVersion !== request.expectedSnapshotVersion) {
    throw new GatewayCallError("STALE_VERSION", "Snapshot version is stale.");
  }
  const computed = compute(workspace, request, stressHeader);
  const current = workspace.snapshot.currentPlan;
  if (current && current.forecastHash === computed.plan.forecastHash) {
    await ensureProposed(gateway, session, workspace, current);
    return {
      snapshotVersion: workspace.snapshot.snapshotVersion,
      plan: current,
      candidates: computed.candidates,
      forecast: workspace.snapshot.forecast,
      excludedInstruments: computed.excludedInstruments,
      comparison: computed.comparison,
    };
  }
  const stored = await gateway.storePlan(
    session,
    request.expectedSnapshotVersion,
    computed.plan,
    computed.forecast,
    computed.candidates,
  );
  if (!stored.ok) {
    if (stored.message.includes("already stored")) {
      const again = await gateway.getWorkspace(session);
      if (again.snapshot.currentPlan) {
        return {
          snapshotVersion: again.snapshot.snapshotVersion,
          plan: again.snapshot.currentPlan,
          candidates: computed.candidates,
          forecast: again.snapshot.forecast,
          excludedInstruments: computed.excludedInstruments,
          comparison: computed.comparison,
        };
      }
    }
    throw new GatewayCallError(stored.code, stored.message);
  }
  await ensureProposed(gateway, session, workspace, computed.plan);
  return {
    snapshotVersion: stored.snapshotVersion,
    plan: computed.plan,
    candidates: computed.candidates,
    forecast: computed.forecast,
    excludedInstruments: computed.excludedInstruments,
    comparison: computed.comparison,
  };
}

function compute(
  workspace: GatewayWorkspace,
  request: CreatePlanRequest,
  stressHeader: 0 | 0.25 | null,
): Omit<StoredPlanBody, "snapshotVersion"> {
  const snapshot = workspace.snapshot;
  const applied = applyScenarioEvents({
    asOfDate: snapshot.persona.asOfDate,
    inflows: snapshot.inflows,
    obligations: snapshot.obligations,
    events: workspace.scenarioEvents,
    stressHeader,
  });
  const obligationIds = applied.emergency
    ? [...new Set([...request.obligationIds, EMERGENCY_OBLIGATION_ID])]
    : request.obligationIds;
  const optimizeInput: OptimizeInput = {
    asOfDate: snapshot.persona.asOfDate,
    horizonDays: request.horizonDays,
    accounts: snapshot.accounts,
    obligations: applied.obligations,
    inflows: applied.inflows,
    policy: snapshot.policies,
    transactions: snapshot.transactions,
    holdings: snapshot.holdings,
    assetPolicies: assetPoliciesEnabled() ? (snapshot.assetPolicies ?? []) : [],
    properties: snapshot.properties,
    hypotheticalFacilities: snapshot.hypotheticalFacilities,
    obligationIds,
    override: request.override,
    stressMarketDrop: applied.stressMarketDrop,
    createdAt: `${snapshot.persona.asOfDate}T00:00:00.000Z`,
  };
  const decision = optimizeFunding(optimizeInput);
  const safe = assessSafeToSpend(optimizeInput);
  const version = workspace.scenarioEvents.length + 1;
  const facts = [...decision.plan.explanationFacts];
  if (safe.status === "computed" && safe.amountCents !== null) {
    const token = `safe_to_spend_cents=${safe.amountCents}`;
    if (!facts.some((fact) => fact.startsWith("safe_to_spend_cents="))) facts.push(token);
  } else if (!facts.some((fact) => fact.startsWith("safe_to_spend_status="))) {
    facts.push("safe_to_spend_status=insufficient_verified_data");
  }
  facts.push(...lineStressFacts(snapshot));
  const plan: FundingPlan = { ...decision.plan, version, explanationFacts: facts };
  const candidates = decision.candidates
    .filter((candidate) => candidate.id !== decision.plan.id)
    .map((candidate) => ({ ...candidate, version }));
  const comparison = compareStrategyCandidates({
    decision: {
      plan,
      candidates: [plan, ...candidates],
      forecast: decision.forecast,
      excludedInstruments: decision.excludedInstruments,
      rankingPolicy: decision.rankingPolicy,
    },
    snapshot: optimizeInput,
  });
  return {
    plan,
    candidates,
    forecast: decision.forecast,
    excludedInstruments: decision.excludedInstruments,
    comparison,
  };
}

/**
 * Quotes the existing secured line at a 0% and a 25% collateral haircut.
 * Numbers are cents from `quoteExistingDraw` and `applyRatioFloor`.
 *
 * @param snapshot - Session snapshot.
 * @returns Machine tokens, or an empty list when the persona has no covenant line.
 * Side effects: none.
 */
function lineStressFacts(snapshot: Omit<WorkspaceSnapshot, "requestId">): string[] {
  const line = snapshot.accounts.find(
    (account) => account.kind === "line_of_credit" && account.creditTerms?.maxLtv !== undefined,
  );
  if (!line || line.creditTerms?.maxLtv === undefined || line.apr === undefined) return [];
  const pledged = new Set(line.creditTerms.collateralAccountIds ?? []);
  const collateral = snapshot.accounts
    .filter((account) => pledged.has(account.id))
    .map((account) => ({
      accountId: account.id,
      marketValueCents: account.marketValueCents ?? 0,
      ineligible: account.kind === "crypto",
    }));
  const eligible = collateral
    .filter((position) => !position.ineligible)
    .reduce((sum, position) => sum + position.marketValueCents, 0);
  const drop = 0.25 as UnitRatio;
  const none = 0 as UnitRatio;
  const before = quoteExistingDraw(line, cents(0), annualRate(line.apr), 180, none, collateral);
  const after = quoteExistingDraw(line, cents(0), annualRate(line.apr), 180, drop, collateral);
  const need =
    snapshot.obligations.find((obligation) => obligation.type === "purchase")?.amountCents ?? 0;
  const capacityBefore = before.stressedCapacityCents ?? 0;
  const capacityAfter = after.stressedCapacityCents ?? 0;
  return [
    `stress_securities_before_cents=${eligible}`,
    `stress_securities_after_cents=${applyRatioFloor(eligible, 0.75)}`,
    `stress_capacity_before_cents=${capacityBefore}`,
    `stress_capacity_after_cents=${capacityAfter}`,
    `stress_headroom_after_cents=${capacityAfter - need}`,
    `stress_need_cents=${need}`,
  ];
}

async function ensureProposed(
  gateway: ConvexGateway,
  session: GatewaySession,
  workspace: GatewayWorkspace,
  plan: FundingPlan,
): Promise<void> {
  const open = workspace.snapshot.workItems.find(
    (item) =>
      item.planId === plan.id &&
      (item.state === "NEW" || item.state === "PROPOSED" || item.state === "APPROVED"),
  );
  if (open?.state === "PROPOSED" || open?.state === "APPROVED") return;
  const version = workspace.snapshot.snapshotVersion;
  let workItemId = open?.id;
  if (!workItemId) {
    const created = await gateway.createWorkItem(
      session,
      version,
      `Fund plan v${plan.version}`.slice(0, 200),
      plan.obligationIds,
      plan.id,
    );
    if (!created.ok) {
      if (created.code === "STALE_VERSION") return;
      throw new GatewayCallError(created.code, created.message);
    }
    workItemId = created.workItemId;
  }
  const proposed = await gateway.transitionWorkItem(session, {
    expectedSnapshotVersion: version,
    workItemId,
    command: "propose",
    actor: "system",
    origin: "gateway",
    idempotencyKey: `propose-${workItemId}`,
    planId: plan.id,
  });
  if (!proposed.ok && proposed.code !== "STALE_VERSION") {
    throw new GatewayCallError(proposed.code, proposed.message);
  }
}
