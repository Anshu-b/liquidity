/**
 * @module
 * Deterministic explanation facts.
 *
 * These strings are produced from plan fields and from the notes the scheduler
 * recorded. They are not a language-model completion. Claude may quote them
 * later; it does not author the numbers.
 */
import type { FundingDecision } from "@/lib/contracts";
import { cents, formatUsd } from "@/lib/contracts";
import type { SafeToSpendAssessment } from "@/lib/finance/safeSpend";

/** Extra scheduler notes that are not already columns on the decision. */
export interface ExplanationContext {
  family?: string;
  notes?: readonly string[];
  feasibilityReasons?: readonly string[];
  uncoveredCents?: number | null;
  safeToSpend?: SafeToSpendAssessment;
}

const COMPONENT_LABELS: Record<string, string> = {
  forgone_savings_yield: "Forgone pre-tax savings yield",
  loan_interest: "Illustrative loan interest",
  capital_gains_tax: "Illustrative capital-gains tax",
  card_interest: "Revolving card interest",
};

/**
 * Builds the sentences stored on a plan and shown beside it.
 * Calling it again with the same decision and context returns the same list.
 *
 * @param decision - A decision the optimizer already computed.
 * @param context - Binding gaps, family name, and the safe-to-spend result. Optional.
 * @returns Short factual sentences. Each sentence is traceable to a field or to `context`.
 * Side effects: none.
 */
export function explanationFacts(
  decision: FundingDecision,
  context: ExplanationContext = {},
): string[] {
  const { plan } = decision;
  const facts: string[] = [];
  facts.push(
    `Plan ${plan.id} is ${plan.status} for ${plan.obligationIds.join(", ") || "no obligations"}.`,
  );
  if (context.family) {
    facts.push(`Comparison family: ${context.family}.`);
  }
  if (plan.estimatedCostCents === null) {
    facts.push(
      "No modeled cash cost is shown because this candidate is not a complete funding path.",
    );
  } else {
    facts.push(`Modeled incremental cash cost is ${formatUsd(plan.estimatedCostCents)}.`);
  }
  for (const [key, value] of Object.entries(plan.costBreakdown)) {
    const label = COMPONENT_LABELS[key] ?? key;
    facts.push(`${label} is ${formatUsd(cents(value))}.`);
  }
  if (
    (plan.costBreakdown.capital_gains_tax ?? 0) === 0 &&
    plan.actions.some((action) => action.kind.startsWith("sell_"))
  ) {
    facts.push("Illustrative tax is zero. A loss reduces gain and does not create a cash refund.");
  }

  let savings = 0;
  for (const action of plan.actions) {
    facts.push(
      `${action.kind} from ${action.sourceId} for ${formatUsd(action.amountCents)} is initiated ${action.effectiveOn} and settles ${action.expectedSettlementOn}.`,
    );
    if (action.scenarioOnly) {
      facts.push(`${action.id} is scenario-only and is not sent to a payment provider.`);
    }
    if (action.kind === "savings_transfer") {
      savings += action.amountCents;
    }
  }
  facts.push(`net_savings_contribution_cents=${savings}`);
  facts.push(`Net savings contribution is ${formatUsd(cents(savings))}.`);

  if (
    context.uncoveredCents !== undefined &&
    context.uncoveredCents !== null &&
    context.uncoveredCents > 0
  ) {
    facts.push(`uncovered_cents=${context.uncoveredCents}`);
    facts.push(
      `Uncovered amount is ${formatUsd(cents(context.uncoveredCents))}. No hypothetical facility was used to close it.`,
    );
  }
  for (const note of context.notes ?? []) {
    facts.push(note);
  }
  for (const reason of context.feasibilityReasons ?? []) {
    facts.push(reason);
  }
  for (const excluded of decision.excludedInstruments) {
    facts.push(`${excluded.id} was excluded. ${excluded.reason}`);
  }
  for (const flag of plan.riskFlags) {
    facts.push(`Risk flag: ${flag}.`);
  }
  if (context.safeToSpend) {
    facts.push(...safeToSpendFacts(context.safeToSpend));
  }
  facts.push(`Ranking order: ${decision.rankingPolicy.join("; ")}.`);
  facts.push("This is the best enumerated candidate, not a claim of global optimality.");
  return dedupe(facts.filter((fact) => fact.trim().length > 0));
}

/**
 * @param assessment - Protected-lane spend result.
 * @returns A machine token and a sentence. No amount is emitted when the data is insufficient.
 * Side effects: none.
 */
function safeToSpendFacts(assessment: SafeToSpendAssessment): string[] {
  if (assessment.status === "insufficient_verified_data" || assessment.amountCents === null) {
    return [
      "safe_to_spend_status=insufficient_verified_data",
      "Safe to spend was not computed because verified checking data is missing or stale.",
    ];
  }
  return [
    `safe_to_spend_cents=${assessment.amountCents}`,
    `Safe to spend on the protected lane is ${formatUsd(assessment.amountCents)}.`,
  ];
}

/**
 * @param facts - Sentences that may repeat when an exclusion is also a note.
 * @returns The first copy of each sentence.
 * Side effects: none.
 */
function dedupe(facts: string[]): string[] {
  return [...new Set(facts)];
}
