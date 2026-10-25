/**
 * @module
 * Incident fields for one CREAO recovery.
 * Ranked candidates come from the finance engine. A candidate is approved only
 * when its sale legs pass `validateSaleLegs`. Dollar amounts are not invented
 * here; safe-to-spend figures are integer cents from `assessSafeToSpend`.
 */
import type {
  AssetPolicy,
  CreaoIncidentPacket,
  FundingAction,
  FundingPlan,
  Holding,
  Obligation,
} from "@/lib/contracts";
import { idSchema } from "@/lib/contracts";
import type { FundingDecision } from "@/lib/contracts";
import {
  assessSafeToSpend,
  optimizeFunding,
  saleLegsFromActions,
  validateSaleLegs,
  type OptimizeInput,
} from "@/lib/finance";
import type { GatewayWorkspace } from "@/lib/api/gateway";
import { buildIncidentPacket } from "@/lib/agents";
import { assetPoliciesEnabled } from "@/lib/policies/feature";
import { applyScenarioEvents, EMERGENCY_OBLIGATION_ID } from "@/app/api/_lib/applyEvents";

const HORIZON_DAYS = 60;
const MAX_CANDIDATES = 8;
const MAX_REASONS = 8;

/**
 * Builds the minimized packet for the current workspace.
 *
 * @param workspace - Session snapshot plus the scenario events that invalidated plans.
 * @param workItemId - Work item this recovery is attached to.
 * @returns A contract packet. `approvedCandidateIds` are ranked candidates whose
 *   sale legs pass the asset policies. When the newest scenario invalidated a
 *   feasible plan, `infeasibilityReasons` names the scenario, the before and
 *   after safe-to-spend cents, and the obligation and action diff.
 * @throws If a summary looks like a credential or the work item id is invalid.
 * Side effects: none. The engine is pure.
 */
export function buildRecoveryPacket(
  workspace: GatewayWorkspace,
  workItemId: string,
): CreaoIncidentPacket {
  const policies = assetPoliciesEnabled() ? (workspace.snapshot.assetPolicies ?? []) : [];
  const after = decide(workspace, workspace.scenarioEvents);
  const latest = workspace.scenarioEvents[workspace.scenarioEvents.length - 1];
  const before =
    latest === undefined ? after : decide(workspace, workspace.scenarioEvents.slice(0, -1));
  const stored = workspace.snapshot.currentPlan;
  const approved = idsPassingGuardrails(
    [
      after.decision.plan,
      ...after.decision.candidates.filter((candidate) => candidate.id !== after.decision.plan.id),
    ],
    workspace.snapshot.holdings,
    policies,
  );
  const reasons = infeasibilityReasons({
    latestEvent: latest?.event,
    beforeFeasible: before.decision.plan.status !== "infeasible",
    beforeSafeCents: before.safeCents,
    afterSafeCents: after.safeCents,
    beforeObligations: before.obligations,
    afterObligations: after.obligations,
    beforeActions: before.decision.plan.actions,
    afterActions: after.decision.plan.actions,
    riskFlags: stored?.status === "infeasible" ? stored.riskFlags : after.decision.plan.riskFlags,
    planInfeasible: (stored?.status ?? after.decision.plan.status) === "infeasible",
  });
  const savings =
    after.decision.plan.explanationFacts.find((fact) => fact.startsWith("Net savings")) ??
    `Plan ${after.decision.plan.id} is ${after.decision.plan.status}.`;
  return buildIncidentPacket({
    workItemId,
    snapshotVersion: workspace.snapshot.snapshotVersion,
    beforePlanSummary: summaryFor(stored ?? before.decision.plan),
    afterPlanSummary: savings,
    infeasibilityReasons: reasons,
    approvedCandidateIds: approved,
    allowedActions: ["approve", "reject", "cancel"],
  });
}

interface Ranked {
  decision: FundingDecision;
  obligations: Obligation[];
  safeCents: number | null;
}

function decide(workspace: GatewayWorkspace, events: GatewayWorkspace["scenarioEvents"]): Ranked {
  const snapshot = workspace.snapshot;
  const applied = applyScenarioEvents({
    asOfDate: snapshot.persona.asOfDate,
    inflows: snapshot.inflows,
    obligations: snapshot.obligations,
    events,
    stressHeader: null,
  });
  const obligationIds = applied.obligations
    .filter((row) => row.status !== "paid")
    .map((row) => row.id);
  if (applied.emergency && !obligationIds.includes(EMERGENCY_OBLIGATION_ID)) {
    obligationIds.push(EMERGENCY_OBLIGATION_ID);
  }
  const input: OptimizeInput = {
    asOfDate: snapshot.persona.asOfDate,
    horizonDays: HORIZON_DAYS,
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
    stressMarketDrop: applied.stressMarketDrop,
    createdAt: `${snapshot.persona.asOfDate}T00:00:00.000Z`,
  };
  const decision = optimizeFunding(input);
  const safe = assessSafeToSpend(input);
  return {
    decision,
    obligations: applied.obligations,
    safeCents: safe.status === "computed" ? safe.amountCents : null,
  };
}

/**
 * Keeps ranked plan ids whose sale legs pass the asset policies.
 *
 * @param plans - Ranked candidates, winner first. Infeasible plans are skipped.
 * @param holdings - Holdings the sale legs must match. Units are decimal strings.
 * @param policies - Confirmed policies. An empty list accepts every reconstructed leg.
 * @returns At most eight ids. A plan with an unverified sale leg is omitted.
 *   Does not throw for a policy breach.
 * Side effects: none.
 */
export function idsPassingGuardrails(
  plans: readonly FundingPlan[],
  holdings: readonly Holding[],
  policies: readonly AssetPolicy[],
): string[] {
  const ids: string[] = [];
  for (const plan of plans) {
    if (ids.length >= MAX_CANDIDATES) break;
    if (plan.status === "infeasible") continue;
    if (!idSchema.safeParse(plan.id).success) continue;
    const rebuilt = saleLegsFromActions(plan.actions, holdings);
    if (rebuilt.unverifiedHoldingIds.length > 0) continue;
    if (!validateSaleLegs(rebuilt.legs, holdings, policies).ok) continue;
    ids.push(plan.id);
  }
  return ids;
}

function infeasibilityReasons(input: {
  latestEvent: string | undefined;
  beforeFeasible: boolean;
  beforeSafeCents: number | null;
  afterSafeCents: number | null;
  beforeObligations: readonly Obligation[];
  afterObligations: readonly Obligation[];
  beforeActions: readonly FundingAction[];
  afterActions: readonly FundingAction[];
  riskFlags: readonly string[];
  planInfeasible: boolean;
}): string[] {
  const lines: string[] = [];
  if (input.latestEvent && input.beforeFeasible) {
    lines.push(`scenario ${input.latestEvent} invalidated a feasible plan`);
    lines.push(
      `safe to spend before ${centsText(input.beforeSafeCents)} after ${centsText(input.afterSafeCents)}`,
    );
    lines.push(obligationDiff(input.beforeObligations, input.afterObligations));
    lines.push(
      `actions before ${actionText(input.beforeActions)}; after ${actionText(input.afterActions)}`,
    );
  }
  if (input.planInfeasible) {
    for (const flag of input.riskFlags) {
      if (lines.length >= MAX_REASONS) break;
      if (!lines.includes(flag)) lines.push(flag);
    }
  }
  return lines.slice(0, MAX_REASONS).map((line) => line.slice(0, 400));
}

function summaryFor(plan: FundingPlan): string {
  return `Plan ${plan.id} version ${plan.version} is ${plan.status}.`;
}

function centsText(cents: number | null): string {
  return cents === null ? "unavailable" : `${cents} cents`;
}

function obligationDiff(before: readonly Obligation[], after: readonly Obligation[]): string {
  const beforeIds = new Set(before.map((row) => row.id));
  const afterIds = new Set(after.map((row) => row.id));
  const added = [...afterIds].filter((id) => !beforeIds.has(id));
  const removed = [...beforeIds].filter((id) => !afterIds.has(id));
  const changed = after
    .filter((row) => {
      const prior = before.find((item) => item.id === row.id);
      if (!prior) return false;
      return (
        prior.amountCents !== row.amountCents ||
        prior.dueDate !== row.dueDate ||
        prior.status !== row.status
      );
    })
    .map((row) => row.id);
  if (added.length === 0 && removed.length === 0 && changed.length === 0) {
    return "obligations unchanged";
  }
  return `obligations added ${added.join(",") || "none"}; removed ${removed.join(",") || "none"}; changed ${changed.join(",") || "none"}`;
}

function actionText(actions: readonly FundingAction[]): string {
  if (actions.length === 0) return "none";
  return actions
    .map((action) => `${action.kind}:${action.amountCents}`)
    .join(",")
    .slice(0, 240);
}
