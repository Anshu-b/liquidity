/**
 * @module
 * Maps a scenario preview that contains one purchase into the extension payload.
 *
 * The cents come from `evaluateScenarioImpact`. This file does not project cash
 * and does not write a plan. `requestId` is supplied by the caller and is not hashed.
 */
import {
  purchaseImpactResultSchema,
  type PurchaseDraft,
  type PurchaseImpactResult,
  type ScenarioImpact,
} from "@/lib/contracts";
import { FinanceError } from "@/lib/finance/errors";

/** Extension forecast arrays stop at this many daily rows. */
const MAX_FORECAST_ROWS = 120;

/**
 * Builds a `PurchaseImpactResult` from a preview that already applied one purchase.
 *
 * @param impact - Result of `evaluateScenarioImpact`. Money fields are integer cents. Dates are `YYYY-MM-DD`.
 * @param requestId - Caller-supplied id, 8 to 200 characters. It is copied onto the result and is not part of `scenarioHash`.
 * @returns A value that parses as `purchaseImpactResultSchema`. `purchase` is the draft from the change.
 *   `safeToSpend` copies `assessSafeToSpend`. A debit that exceeds the before figure has a negative `afterCents`.
 * @throws FinanceError `invalid_scenario` when the preview has no purchase draft, a bill does not fit the extension schema, or the assembled object fails that schema.
 * Side effects: none.
 */
export function toPurchaseImpactResult(
  impact: ScenarioImpact,
  requestId: string,
): PurchaseImpactResult {
  const change = impact.changes.find((item) => item.type === "purchase");
  if (!change || change.type !== "purchase") {
    throw new FinanceError(
      "invalid_scenario",
      "Purchase impact requires a preview that applied one purchase change.",
    );
  }
  const effect = impact.purchase;
  const warnings = [...impact.warnings];
  const baselineForecast = limitRows(impact.lanes.baseline, warnings);
  const withPurchaseForecast = limitRows(impact.lanes.disrupted, warnings);
  const optimized = impact.lanes.optimized;
  const optimizedForecast = optimized ? limitRows(optimized, warnings) : undefined;
  const obligations = effect?.existingObligations ?? [];
  for (const obligation of obligations) {
    if (obligation.amountCents <= 0 || obligation.amountCents > 25_000_000) {
      throw new FinanceError(
        "invalid_scenario",
        `Obligation ${obligation.id} does not fit the purchase-impact bill list.`,
      );
    }
    if (obligation.title.length > 160) {
      throw new FinanceError(
        "invalid_scenario",
        `Obligation ${obligation.id} title does not fit the purchase-impact bill list.`,
      );
    }
  }
  const plan = impact.strategy.hypotheticalPlan;
  const body = {
    requestId,
    workspaceVersion: impact.snapshotVersion,
    scenarioHash: impact.scenarioHash,
    asOfDate: impact.asOfDate,
    purchase: change.purchase satisfies PurchaseDraft,
    affordability: effect?.affordability ?? "insufficient_data",
    assumptions: impact.assumptions.map((item) => ({
      id: item.id,
      label: item.label,
      verification: item.verification,
    })),
    immediate: { ...effect?.immediate },
    paymentTiming: {
      ...(effect?.paymentTiming.existingStatementDueCents != null
        ? { nextStatementDueCents: effect.paymentTiming.existingStatementDueCents }
        : {}),
      ...(effect?.paymentTiming.projectedPurchasePayableOn
        ? { projectedPurchasePayableOn: effect.paymentTiming.projectedPurchasePayableOn }
        : {}),
      timingConfidence: effect?.paymentTiming.timingConfidence ?? "unknown",
    },
    existingObligations: obligations.map((obligation) => ({
      id: obligation.id,
      amountCents: obligation.amountCents,
      dueDate: obligation.dueDate,
      title: obligation.title,
    })),
    incrementalFundingNeededCents: impact.comparison.incrementalFundingNeededCents,
    ...(impact.comparison.firstPotentialShortfallOn
      ? { firstPotentialShortfallOn: impact.comparison.firstPotentialShortfallOn }
      : {}),
    baselineForecast,
    withPurchaseForecast,
    ...(optimizedForecast ? { optimizedForecast } : {}),
    candidateSummaries: [
      {
        id: plan.id,
        title: `Hypothetical plan is ${plan.status}`,
        feasible: plan.status !== "infeasible",
        estimatedCostCents: plan.estimatedCostCents,
      },
    ],
    rejectionReasons: [...(effect?.rejectionReasons ?? [])].sort(),
    warningCodes: [...new Set(warnings)].sort(),
    safeToSpend: signedSafeToSpend(impact),
  };
  const parsed = purchaseImpactResultSchema.safeParse(body);
  if (!parsed.success) {
    throw new FinanceError(
      "invalid_scenario",
      "The purchase impact does not match PurchaseImpactResult.",
    );
  }
  return parsed.data;
}

/**
 * Copies the evaluator's safe-to-spend pair.
 * A checking debit that the protected search can no longer absorb is reported
 * as `beforeCents - amount`. That negative is the excess over safe to spend,
 * not a forecast balance. Card and omitted methods keep the non-negative search.
 *
 * @param impact - Preview that already applied one purchase. Cents are integers.
 * @returns `beforeCents` and `afterCents`. Null when the evaluator had no verified checking figure.
 * Side effects: none.
 */
function signedSafeToSpend(impact: ScenarioImpact): {
  beforeCents: number | null;
  afterCents: number | null;
} {
  const before = impact.safeToSpend.beforeCents;
  const after = impact.safeToSpend.afterCents;
  const change = impact.changes.find((item) => item.type === "purchase");
  const amount = change?.type === "purchase" ? change.purchase.amountCents : null;
  const debit = impact.purchase?.method === "debit" && impact.purchase.applied;
  if (debit && before !== null && after !== null && after === 0 && amount !== null && amount > before) {
    return { beforeCents: before, afterCents: before - amount };
  }
  return { beforeCents: before, afterCents: after };
}

function limitRows<T>(rows: readonly T[], warnings: string[]): T[] {
  if (rows.length <= MAX_FORECAST_ROWS) return [...rows];
  warnings.push("forecast_truncated");
  return rows.slice(0, MAX_FORECAST_ROWS);
}
