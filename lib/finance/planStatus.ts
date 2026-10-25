/**
 * @module
 * One status and one headline for a funding plan.
 *
 * The UI must not invent a second verdict. `funded`, `safe`, and `approved`
 * appear only when the engine has already verified the matching state.
 * An infeasible plan never receives those words. Money arguments are cents.
 */
import type { PlanStatus, WorkState } from "@/lib/contracts";
import { cents, formatUsd } from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";

/** Lifecycle a person can be told. Distinct from the stored `PlanStatus`. */
export const PLAN_LIFECYCLES = [
  "current",
  "hypothetical",
  "proposed_feasible",
  "proposed_infeasible",
  "awaiting_approval",
  "approved",
  "executed",
  "failed",
] as const;

/** See `PLAN_LIFECYCLES`. */
export type PlanLifecycle = (typeof PLAN_LIFECYCLES)[number];

/** Inputs that already came from the engine or a stored work item. */
export interface PlanStatusInput {
  /**
   * `current` is the books with no proposal.
   * `hypothetical` is a dry run.
   * `proposal` is an enumerated or stored plan. Default when `planStatus` is set.
   */
  context?: "current" | "hypothetical" | "proposal";
  /** Stored engine status. Null when no plan exists. */
  planStatus?: PlanStatus | null;
  /** True only when the protected lane also cleared. */
  protectedFeasible?: boolean;
  /** Stored work-item state. Does not override an infeasible plan into approval. */
  workState?: WorkState | null;
  /** True only after a provider acknowledgement. A simulated row is not execution. */
  executed?: boolean;
  /** Feasibility sentences or uncertainty codes. Not rewritten into a success. */
  reasons?: readonly string[];
  /** Lowest checking close on the explained forecast, in cents. */
  lowestCheckingCents?: number | null;
  /** Policy floor, in cents. */
  checkingFloorCents?: number | null;
}

/** The only verdict the product copy should repeat. */
export interface DerivedPlanStatus {
  lifecycle: PlanLifecycle;
  /** Plain English. Does not say funded, safe, or approved unless the lifecycle allows it. */
  headline: string;
  /** True when the engine status is not `infeasible`. */
  engineFeasible: boolean;
  /** True when the protected lane cleared. */
  protectedFeasible: boolean;
}

const FUNDED = /\bfunded\b/i;
const SAFE = /\bsafe\b/i;
const APPROVED = /\bapproved\b/i;

/**
 * Derives the lifecycle and the headline from engine status and work state.
 *
 * @param input - Plan status, work state, and optional floor figures in cents. Omitted means the current books.
 * @returns The lifecycle, a headline, and the two feasibility flags. `engineFeasible` is false when status is `infeasible` or absent.
 * @throws FinanceError `headline_rejected` when the sentence would call an unverified plan funded, safe, or approved.
 * Side effects: none.
 */
export function derivePlanStatus(input: PlanStatusInput = {}): DerivedPlanStatus {
  const context = input.context ?? (input.planStatus ? "proposal" : "current");
  const planStatus = input.planStatus ?? null;
  const protectedFeasible = input.protectedFeasible === true;
  const engineFeasible = planStatus !== null && planStatus !== "infeasible";
  const work = input.workState ?? null;
  const lifecycle = lifecycleFor({
    context,
    planStatus,
    engineFeasible,
    work,
    executed: input.executed === true,
  });
  const headline = headlineFor(lifecycle, {
    ...input,
    engineFeasible,
    protectedFeasible,
  });
  assertHonestHeadline(headline, lifecycle, protectedFeasible);
  return { lifecycle, headline, engineFeasible, protectedFeasible };
}

function lifecycleFor(input: {
  context: "current" | "hypothetical" | "proposal";
  planStatus: PlanStatus | null;
  engineFeasible: boolean;
  work: WorkState | null;
  executed: boolean;
}): PlanLifecycle {
  if (input.executed || input.planStatus === "executed" || input.work === "POSTED") {
    return "executed";
  }
  if (input.work === "FAILED") return "failed";
  if (input.context === "current" || input.planStatus === null) return "current";
  if (input.context === "hypothetical") return "hypothetical";
  if (!input.engineFeasible) return "proposed_infeasible";
  if (input.work === "APPROVED" || input.work === "EXECUTING") return "approved";
  if (
    input.planStatus === "needs_approval" ||
    input.work === "PROPOSED" ||
    input.work === "NEEDS_INFO" ||
    input.work === "NEW"
  ) {
    return "awaiting_approval";
  }
  return "proposed_feasible";
}

function headlineFor(
  lifecycle: PlanLifecycle,
  input: PlanStatusInput & { engineFeasible: boolean; protectedFeasible: boolean },
): string {
  const floor = floorClause(input.lowestCheckingCents, input.checkingFloorCents);
  const reason = plainReason(input.reasons ?? []);
  if (lifecycle === "current") {
    return "This is the current forecast. No funding plan has been proposed, and nothing has moved.";
  }
  if (lifecycle === "failed") {
    return "The action failed. No transfer was confirmed, and nothing should be described as complete.";
  }
  if (lifecycle === "executed") {
    return "The sandbox action was executed after it was accepted. That is the only state in which this plan was funded.";
  }
  if (lifecycle === "approved") {
    return "This plan was approved by a person. It has not been executed, and no transfer has posted.";
  }
  if (!input.engineFeasible) {
    const lead =
      lifecycle === "hypothetical"
        ? "No feasible funding strategy found under your current constraints. This is a what-if, and nothing has moved."
        : "No feasible funding strategy found under your current constraints.";
    return joinSentences(lead, reason, floor);
  }
  if (!input.protectedFeasible) {
    const waiting =
      lifecycle === "awaiting_approval" ? " It is waiting for a person to accept it." : "";
    const prefix = lifecycle === "hypothetical" ? "This what-if" : "This proposal";
    return `${prefix} depends on income that is not confirmed. It does not hold the reserves if that income does not arrive.${waiting} Nothing has moved.`;
  }
  if (lifecycle === "hypothetical") {
    return "This what-if can cover the bills from checking and savings and holds the reserves. It has not been accepted, and nothing has moved.";
  }
  if (lifecycle === "awaiting_approval") {
    return "This plan can cover the bills from checking and savings and holds the reserves. It is waiting for a person to accept it. Nothing has moved.";
  }
  return "This proposal can cover the bills from checking and savings and holds the reserves. Nothing has moved.";
}

/**
 * @param reasons - Engine reasons. Machine tokens about missing checking become one sentence.
 * @returns A short clause, or an empty string when the reason is internal jargon.
 * Side effects: none.
 */
function plainReason(reasons: readonly string[]): string {
  if (reasons.some((reason) => reason.startsWith("checking_"))) {
    return "Verified checking data is missing, so no balance was invented.";
  }
  for (const reason of reasons) {
    const short = /Conditional lane is short (\d+) cents/.exec(reason);
    if (short?.[1]) {
      return `The forecast is short ${formatUsd(cents(Number(short[1])))} against a reserve floor.`;
    }
    if (reason.includes("unverified inflow")) {
      return "The plan depends on income that is not confirmed.";
    }
    if (reason.includes("Hypothetical financing")) {
      return "Unapproved credit was not counted as cash.";
    }
    if (reason.includes("disallows sales")) return "The policy does not allow selling investments.";
    if (reason.includes("disallows borrowing")) return "The policy does not allow borrowing.";
    if (reason.includes("POLICY_ASSET_PROTECTED")) return "A protected holding cannot be sold.";
    if (reason.includes("payment buffer")) {
      return "Paying on the due date ignores the reserve buffer.";
    }
    if (reason.includes("exceeds available credit")) {
      return "The draw is larger than the approved credit line.";
    }
  }
  return "";
}

/**
 * @param lowest - Lowest checking close, in cents.
 * @param floor - Checking floor, in cents.
 * @returns A sentence when the low point is under the floor. Empty otherwise.
 * Side effects: none.
 */
function floorClause(lowest: number | null | undefined, floor: number | null | undefined): string {
  if (lowest === null || lowest === undefined || floor === null || floor === undefined) return "";
  if (!Number.isSafeInteger(lowest) || !Number.isSafeInteger(floor) || lowest >= floor) return "";
  return `Lowest checking is ${formatUsd(cents(lowest))} against the ${formatUsd(cents(floor))} floor.`;
}

function joinSentences(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ")
    .replaceAll(/\s+/g, " ");
}

/**
 * @param headline - Sentence about to be returned.
 * @param lifecycle - Derived lifecycle.
 * @param protectedFeasible - Protected-lane result.
 * @throws FinanceError `headline_rejected` when the sentence overclaims.
 * Side effects: none.
 */
function assertHonestHeadline(
  headline: string,
  lifecycle: PlanLifecycle,
  protectedFeasible: boolean,
): void {
  const funded = FUNDED.test(headline);
  const safe = SAFE.test(headline);
  const approved = APPROVED.test(headline);
  const failed =
    lifecycle === "proposed_infeasible" || lifecycle === "failed" || lifecycle === "current";
  if (funded && lifecycle !== "executed") {
    throw new FinanceError("headline_rejected", "A headline said funded before execution.");
  }
  if (approved && lifecycle !== "approved" && lifecycle !== "executed") {
    throw new FinanceError(
      "headline_rejected",
      "A headline said approved before a person accepted it.",
    );
  }
  if (safe && !protectedFeasible) {
    throw new FinanceError(
      "headline_rejected",
      "A headline said safe before the protected lane cleared.",
    );
  }
  if (failed && (funded || safe || approved)) {
    throw new FinanceError(
      "headline_rejected",
      "An infeasible or failed state was described as funded, safe, or approved.",
    );
  }
}
