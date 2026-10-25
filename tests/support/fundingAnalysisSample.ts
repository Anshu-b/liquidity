/**
 * Minimal `FundingAnalysis` bodies for Jeronimo screen tests.
 * Amounts are integer cents. These are not engine results.
 */
import { cents, isoDate } from "@/lib/contracts";
import type { FundingAnalysis, FundingAnalysisCandidate } from "@/lib/contracts/fundingAnalysis";

/**
 * A feasible card plan with one later funding flow.
 *
 * @param label - Candidate label shown on the decision screen.
 * @returns A schema-shaped analysis. `status` is `feasible`.
 * Side effects: none.
 */
export function feasibleAnalysis(label = "Card, then savings"): FundingAnalysis {
  return {
    asOfDate: isoDate("2026-10-24"),
    purchaseAmountCents: cents(240_000),
    merchant: "BJ's Restaurant & Brewhouse",
    status: "feasible",
    recommendedCandidateId: "card-plan",
    candidates: [candidate(true, label)],
    nodes: nodes(),
    timeline: timeline(true),
    policiesApplied: [
      { instrumentKey: "US_EQUITY:NVDA", rule: "never_sell", label: "NVIDIA stays unsold" },
    ],
    debug: debug(),
  };
}

/**
 * An infeasible analysis. The recommended id is null.
 *
 * @returns A schema-shaped analysis. `status` is `infeasible`.
 * Side effects: none.
 */
export function infeasibleAnalysis(): FundingAnalysis {
  return {
    ...feasibleAnalysis("Cash only"),
    status: "infeasible",
    recommendedCandidateId: null,
    candidates: [candidate(false, "Cash only")],
    timeline: timeline(false),
  };
}

function candidate(feasible: boolean, label: string): FundingAnalysisCandidate {
  return {
    id: "card-plan",
    kind: "card_then_fund",
    label,
    feasible,
    rejectionReasons: feasible
      ? []
      : [
          {
            code: "insufficient_liquidity",
            text: "Cash cannot cover the group dinner and the reserve.",
          },
        ],
    costs: {
      interestCents: cents(0),
      shortTermTaxCents: null,
      longTermTaxCents: null,
      combinedTaxCents: null,
      feesCents: cents(0),
      forgoneYieldCents: cents(0),
      totalCents: feasible ? cents(500) : null,
      totalUnavailableReason: feasible ? null : "Not a complete path.",
    },
    checkoutMethod: "card",
    flows: [
      {
        id: "flow-1",
        fromNode: "checking",
        toNode: "purchase",
        amountCents: cents(240_000),
        date: isoDate("2026-11-18"),
        phase: "later",
        costCents: cents(0),
        constraintIds: [],
      },
    ],
    lowestBalance: {
      accountId: "jeronimo-checking",
      cents: cents(45_000),
      date: isoDate("2026-10-24"),
    },
    floorViolations: [],
    portfolioImpact: {
      soldInstrumentKeys: [],
      protectedInstrumentKeys: ["US_EQUITY:NVDA"],
      illustrativeGainCents: null,
      notes: feasible ? ["The card covers checkout. Savings covers the statement."] : [],
    },
  };
}

function nodes(): FundingAnalysis["nodes"] {
  return [
    {
      id: "checking",
      kind: "checking",
      label: "Checking",
      locked: false,
      balanceCents: cents(45_000),
    },
    {
      id: "purchase",
      kind: "purchase",
      label: "Group dinner",
      locked: false,
      balanceCents: cents(240_000),
    },
  ];
}

function timeline(withPlan: boolean): FundingAnalysis["timeline"] {
  const day = {
    date: isoDate("2026-10-24"),
    checkingClosingCents: cents(45_000),
    savingsClosingCents: cents(60_000),
  };
  return {
    checkingFloorCents: cents(20_000),
    savingsFloorCents: cents(10_000),
    baseline: [day],
    withPurchase: [day],
    withPlan: withPlan ? [day] : [],
    markers: [],
  };
}

function debug(): FundingAnalysis["debug"] {
  return {
    engineVersion: "test",
    planIds: ["card-plan"],
    candidateIds: ["card-plan"],
    forecastHash: null,
    obligationIds: ["rent"],
  };
}
