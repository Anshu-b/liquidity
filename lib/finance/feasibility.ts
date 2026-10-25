/**
 * @module
 * Feasibility gate. A candidate that fails here is not ranked as a usable plan.
 *
 * The conditional lane may include unverified inflows. A plan that clears only
 * that lane is still proposable, and `protectedFeasible` is false so the caller
 * marks it `conditional` instead of `ready`. Hypothetical financing, disallowed
 * sales, disallowed borrowing, and a due-date baseline that ignores the buffer
 * are hard failures.
 */
import type { Cents, FundingPlan, Policy } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { isoDate, type IsoDate } from "@/lib/contracts";
import { saleLegsFromActions, validateSaleLegs } from "@/lib/finance/assetPolicyRules";
import { ASSUMPTION_IDS } from "@/lib/finance/assumptions";
import { normalizeSnapshot } from "@/lib/finance/snapshot";
import { simulate, type SimDay } from "@/lib/finance/simulate";
import type { ProjectionInput } from "@/lib/finance/types";

/**
 * Why a candidate cannot be executed.
 * `uncoveredCents` is the largest floor gap in the conditional lane, in cents.
 * It is null when the candidate is feasible.
 */
export interface FeasibilityResult {
  feasible: boolean;
  /** True when the same actions also clear the protected lane, which ignores unverified inflows. */
  protectedFeasible: boolean;
  reasons: string[];
  uncoveredCents: Cents | null;
}

/**
 * Replays a plan on both lanes.
 *
 * @param plan - Candidate under test. `assumptionIds` selects due-date versus buffer timing.
 * @param snapshot - The inputs the projector saw.
 * @param policy - Reserve and permission policy. Overrides a policy carried on the snapshot argument.
 * @returns Feasibility, without mutating the plan.
 * Side effects: none.
 */
export function evaluateFeasibility(
  plan: FundingPlan,
  snapshot: ProjectionInput,
  policy: Policy,
): FeasibilityResult {
  const normalized = normalizeSnapshot({ ...snapshot, policy, plannedActions: plan.actions });
  const timing = plan.assumptionIds.includes(ASSUMPTION_IDS.paymentOnDueDate) ? "due" : "buffer";
  const paymentDateOverrides = {
    ...normalized.paymentDateOverrides,
    ...overridesFromAssumptions(plan.assumptionIds),
  };
  const conditional = simulate(normalized, {
    includeUnverifiedInflows: true,
    paymentTiming: timing,
    actions: plan.actions,
    paymentDateOverrides,
  });
  const protectedLane = simulate(normalized, {
    includeUnverifiedInflows: false,
    paymentTiming: timing,
    actions: plan.actions,
    paymentDateOverrides,
  });

  const reasons: string[] = [];
  if (plan.actions.some((action) => action.kind.startsWith("hypothetical_"))) {
    reasons.push("Hypothetical financing was used to meet a due date.");
  }
  if (
    !policy.allowSales &&
    plan.actions.some((action) => action.kind === "sell_security" || action.kind === "sell_crypto")
  ) {
    reasons.push("The policy disallows sales.");
  }
  if (
    !policy.allowBorrowing &&
    plan.actions.some(
      (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
    )
  ) {
    reasons.push("The policy disallows borrowing.");
  }
  if (timing === "due" && policy.paymentBufferDays > 0) {
    reasons.push(
      "The payment buffer was ignored. Paying on the due date is not the buffered plan.",
    );
  }
  if (normalized.assetPolicies.length > 0) {
    const rebuilt = saleLegsFromActions(plan.actions, normalized.holdings);
    if (rebuilt.unverifiedHoldingIds.length > 0) {
      reasons.push(
        "POLICY_ASSET_PROTECTED: a sale leg could not be matched to a verified holding.",
      );
    }
    const checked = validateSaleLegs(rebuilt.legs, normalized.holdings, normalized.assetPolicies);
    for (const violation of checked.violations) {
      reasons.push(violation.message);
    }
  }
  for (const action of plan.actions) {
    if (action.kind !== "existing_credit_line" && action.kind !== "existing_heloc") {
      continue;
    }
    const facility = normalized.accounts.find((account) => account.id === action.sourceId);
    const available = facility?.availableCreditCents ?? 0;
    if (action.amountCents > available) {
      reasons.push(`Draw on ${action.sourceId} exceeds available credit of ${available} cents.`);
    }
  }

  const conditionalShort = largestShortfall(conditional, policy);
  const protectedShort = largestShortfall(protectedLane, policy);
  if (conditionalShort > 0) {
    reasons.push(`Conditional lane is short ${conditionalShort} cents against a reserve floor.`);
  }
  const hardFailure = reasons.length > 0;
  const protectedFeasible = !hardFailure && protectedShort === 0;
  if (!hardFailure && protectedShort > 0) {
    reasons.push("The plan depends on an unverified inflow. It is conditional, not ready.");
  }

  return {
    feasible: !hardFailure,
    protectedFeasible,
    reasons,
    uncoveredCents: conditionalShort > 0 ? cents(conditionalShort) : null,
  };
}

/**
 * @param days - One lane of a simulation.
 * @param policy - Floors.
 * @returns The largest number of cents by which checking or savings broke a floor or went negative.
 * Side effects: none.
 */
/**
 * Reads `early-pay-{obligationId}-{YYYY-MM-DD}` assumption ids.
 *
 * @param assumptionIds - Ids stored on the plan.
 * @returns Payment-date overrides. Invalid dates are skipped.
 * Side effects: none.
 */
export function overridesFromAssumptions(
  assumptionIds: readonly string[],
): Record<string, IsoDate> {
  const overrides: Record<string, IsoDate> = {};
  for (const id of assumptionIds) {
    const match = /^early-pay-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(id);
    if (!match?.[1] || !match[2]) {
      continue;
    }
    try {
      overrides[match[1]] = isoDate(match[2]);
    } catch {
      continue;
    }
  }
  return overrides;
}

function largestShortfall(days: readonly SimDay[], policy: Policy): number {
  let worst = 0;
  for (const day of days) {
    worst = Math.max(
      worst,
      policy.checkingFloorCents - day.checkingTroughCents,
      -day.checkingTroughCents,
      policy.savingsFloorCents - day.savingsTroughCents,
      -day.savingsTroughCents,
    );
  }
  return Math.max(0, worst);
}
