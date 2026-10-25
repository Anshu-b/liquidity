/**
 * TEST FIXTURES. Not shown in the product.
 *
 * Figures are the engine results R0 validated for Jeronimo on 2026-10-24:
 * card checkout with NVDA protected costs 5,915 cents (tax 5,910 + yield 5) and
 * sells DROP and ORCH later; unlocking NVDA costs 5 cents and sells DROP and NVDA;
 * a 20% market drop costs 1,899 cents; debit is infeasible and has no plan lane.
 * Flow amounts and settlement dates are the optimizer actions from that run.
 */
import { fundingAnalysisSchema, type FundingAnalysis } from "@/lib/contracts/fundingAnalysis";

const TAX_5910 = 5_910;
const YIELD = 5;
const COST_CARD = 5_915;
const COST_UNLOCKED = 5;
const COST_STRESS = 1_899;
const TAX_STRESS = 1_894;

const nodes = [
  {
    id: "jeronimo-checking",
    kind: "checking",
    label: "Checking",
    locked: false,
    balanceCents: 45_000,
  },
  {
    id: "jeronimo-savings",
    kind: "savings",
    label: "Savings",
    locked: false,
    balanceCents: 60_000,
  },
  { id: "jeronimo-card", kind: "card", label: "Credit card", locked: false, balanceCents: 410_000 },
  { id: "jeronimo-drop", kind: "holding", label: "DROP", locked: false, balanceCents: 40_000 },
  { id: "jeronimo-orch", kind: "holding", label: "ORCH", locked: false, balanceCents: 460_000 },
  { id: "jeronimo-nvda", kind: "holding", label: "NVDA", locked: true, balanceCents: 700_000 },
  { id: "jeronimo-peak", kind: "holding", label: "PEAK", locked: false, balanceCents: 650_000 },
  {
    id: "party-purchase",
    kind: "purchase",
    label: "Group dinner for about 10",
    locked: false,
    balanceCents: 240_000,
  },
  {
    id: "party-statement",
    kind: "statement",
    label: "Party statement",
    locked: false,
    balanceCents: 240_000,
  },
  { id: "jeronimo-rent", kind: "bill", label: "Rent", locked: false, balanceCents: 90_000 },
  {
    id: "jeronimo-paycheck",
    kind: "paycheck",
    label: "Paycheck",
    locked: false,
    balanceCents: 120_000,
  },
] as const;

function day(date: string, checking: number, savings: number) {
  return { date, checkingClosingCents: checking, savingsClosingCents: savings };
}

/** Protected-card forecast anchors from `evaluateScenarioImpact`. Checking cents, then savings cents. */
const cardBaseline = [
  day("2026-10-24", 45_000, 60_000),
  day("2026-10-26", 45_000, 60_000),
  day("2026-10-29", 110_000, 10_000),
  day("2026-10-30", 20_000, 10_000),
  day("2026-11-03", 20_000, 10_000),
  day("2026-11-06", 20_000, 10_000),
  day("2026-11-10", 20_000, 10_000),
  day("2026-11-13", 140_000, 10_000),
  day("2026-11-18", 102_000, 10_000),
  day("2026-12-15", 102_000, 10_000),
  day("2026-12-18", 102_000, 10_000),
];

const cardPurchaseLane = [
  day("2026-10-24", 45_000, 60_000),
  day("2026-10-26", 45_000, 60_000),
  day("2026-10-29", 45_000, 60_000),
  day("2026-10-30", -45_000, 60_000),
  day("2026-11-03", -45_000, 60_000),
  day("2026-11-06", -50_500, 60_000),
  day("2026-11-10", -50_500, 60_000),
  day("2026-11-13", 69_500, 60_000),
  day("2026-11-18", 31_500, 60_000),
  day("2026-12-15", 31_500, 60_000),
  day("2026-12-18", -208_500, 60_000),
];

const cardPlanLane = [
  day("2026-10-24", 45_000, 60_000),
  day("2026-10-26", 45_000, 60_000),
  day("2026-10-29", 110_000, 10_000),
  day("2026-10-30", 20_000, 10_000),
  day("2026-11-03", 20_000, 10_000),
  day("2026-11-06", 20_000, 10_000),
  day("2026-11-10", 20_000, 10_000),
  day("2026-11-13", 140_000, 10_000),
  day("2026-11-18", 102_000, 10_000),
  day("2026-12-15", 260_000, 10_000),
  day("2026-12-18", 20_000, 10_000),
];

const markers = [
  {
    id: "mark-paycheck",
    date: "2026-11-13",
    label: "Paycheck",
    amountCents: 120_000,
    kind: "paycheck",
  },
  {
    id: "mark-issued",
    date: "2026-11-18",
    label: "Issued statement",
    amountCents: 38_000,
    kind: "statement",
  },
  {
    id: "mark-party",
    date: "2026-12-18",
    label: "Party statement",
    amountCents: 240_000,
    kind: "statement",
  },
  { id: "mark-rent", date: "2026-11-03", label: "Rent", amountCents: 90_000, kind: "bill" },
  {
    id: "mark-floor",
    date: "2026-10-30",
    label: "Checking below reserve",
    amountCents: 65_000,
    kind: "floor",
  },
];

function cost(total: number | null, tax: number | null, yieldCents: number, reason: string | null) {
  return {
    interestCents: 0,
    shortTermTaxCents: null,
    longTermTaxCents: null,
    combinedTaxCents: tax,
    feesCents: 0,
    forgoneYieldCents: yieldCents,
    totalCents: total,
    totalUnavailableReason: reason,
  };
}

function emptyImpact(notes: string[]) {
  return {
    soldInstrumentKeys: [],
    protectedInstrumentKeys: ["US_EQUITY:NVDA"],
    illustrativeGainCents: null,
    notes,
  };
}

const checkout = {
  id: "flow-card-purchase",
  fromNode: "jeronimo-card",
  toNode: "party-purchase",
  amountCents: 240_000,
  date: "2026-10-26",
  phase: "checkout" as const,
  costCents: 0,
  constraintIds: ["Available credit covers the purchase."],
};

function laterSale(id: string, fromNode: string, amountCents: number, date: string) {
  return {
    id,
    fromNode,
    toNode: "party-statement",
    amountCents,
    date,
    phase: "later" as const,
    costCents: 0,
    constraintIds: ["Equity settlement is T+1."],
  };
}

const dropSales = [
  laterSale("flow-drop-1029", "jeronimo-drop", 15_000, "2026-10-29"),
  laterSale("flow-drop-1105", "jeronimo-drop", 5_500, "2026-11-05"),
  laterSale("flow-drop-1215", "jeronimo-drop", 19_499, "2026-12-15"),
];

const savingsFlow = {
  id: "flow-savings-1029",
  fromNode: "jeronimo-savings",
  toNode: "jeronimo-checking",
  amountCents: 50_000,
  date: "2026-10-29",
  phase: "later" as const,
  costCents: YIELD,
  constraintIds: [
    "65000 cents must settle before 2026-10-30 or checking finishes under the floor.",
  ],
};

const cardCandidate = {
  id: "card-later",
  kind: "card_then_fund" as const,
  label: "Card now, sell DROP and ORCH later",
  feasible: true,
  rejectionReasons: [],
  costs: cost(COST_CARD, TAX_5910, YIELD, null),
  checkoutMethod: "card" as const,
  flows: [
    ...dropSales,
    laterSale("flow-orch-1215", "jeronimo-orch", 138_501, "2026-12-15"),
    savingsFlow,
    checkout,
  ],
  lowestBalance: { accountId: "jeronimo-checking", cents: 20_000, date: "2026-10-30" },
  floorViolations: [],
  portfolioImpact: {
    soldInstrumentKeys: ["US_EQUITY:DROP", "US_EQUITY:ORCH"],
    protectedInstrumentKeys: ["US_EQUITY:NVDA"],
    illustrativeGainCents: null,
    notes: ["Illustrative capital-gains tax is $59.10.", "Forgone pre-tax savings yield is $0.05."],
  },
};

const blockedNvda = {
  id: "sell-nvda",
  kind: "liquidate" as const,
  label: "Sell NVIDIA",
  feasible: false,
  rejectionReasons: [
    {
      code: "blocked_by_policy" as const,
      text: "US_EQUITY:NVDA is protected and is excluded from new collateral proposals.",
    },
  ],
  costs: cost(null, null, 0, "NVIDIA is protected and is not an eligible sale."),
  checkoutMethod: "card" as const,
  flows: [
    {
      id: "flow-nvda-checkout",
      fromNode: "jeronimo-nvda",
      toNode: "party-purchase",
      amountCents: 240_000,
      date: "2026-10-26",
      phase: "checkout" as const,
      costCents: 0,
      constraintIds: [],
    },
  ],
  lowestBalance: { accountId: "jeronimo-checking", cents: 45_000, date: "2026-10-24" },
  floorViolations: [],
  portfolioImpact: emptyImpact(["US_EQUITY:NVDA is never_sell and is not an eligible sale."]),
};

function frame(
  status: FundingAnalysis["status"],
  recommendedCandidateId: string | null,
  candidates: readonly { id: string }[],
  timeline: unknown,
  nodeList: unknown,
  policies: unknown,
  planId: string,
): FundingAnalysis {
  return fundingAnalysisSchema.parse({
    asOfDate: "2026-10-24",
    purchaseAmountCents: 240_000,
    merchant: "BJ's Restaurant & Brewhouse",
    status,
    recommendedCandidateId,
    candidates,
    nodes: nodeList,
    timeline,
    policiesApplied: policies,
    debug: {
      engineVersion: "2026-10-24.1",
      planIds: [planId],
      candidateIds: candidates.map((candidate) => candidate.id),
      forecastHash: "e0d902dc8787e61c",
      obligationIds: [
        "jeronimo-rent",
        "jeronimo-phone",
        "jeronimo-card-statement",
        "scn-card-95363512b23db30f",
      ],
    },
  });
}

const cardTimeline = {
  checkingFloorCents: 20_000,
  savingsFloorCents: 10_000,
  baseline: cardBaseline,
  withPurchase: cardPurchaseLane,
  withPlan: cardPlanLane,
  markers,
};

const nvdaPolicy = [
  { instrumentKey: "US_EQUITY:NVDA", rule: "never_sell" as const, label: "Never sell NVIDIA" },
];

/** Card purchase, NVDA protected. TEST FIXTURE. */
export const cardThenSellFixture: FundingAnalysis = frame(
  "needs_approval",
  "card-later",
  [cardCandidate, blockedNvda],
  cardTimeline,
  [...nodes],
  nvdaPolicy,
  "jeronimo-cash-and-tax-lot-sale-e0d902dc",
);

const unlockedNodes = nodes.map((node) =>
  node.id === "jeronimo-nvda" ? { ...node, locked: false } : node,
);

const unlockedCandidate = {
  ...cardCandidate,
  id: "card-unlocked",
  label: "Card now, sell DROP and NVDA later",
  costs: cost(COST_UNLOCKED, 0, YIELD, null),
  flows: [
    ...dropSales,
    laterSale("flow-nvda-1215", "jeronimo-nvda", 138_501, "2026-12-15"),
    savingsFlow,
    checkout,
  ],
  portfolioImpact: {
    soldInstrumentKeys: ["US_EQUITY:DROP", "US_EQUITY:NVDA"],
    protectedInstrumentKeys: [],
    illustrativeGainCents: null,
    notes: [
      "Illustrative capital-gains tax is $0.00.",
      "Illustrative tax is zero. A loss reduces gain and does not create a cash refund.",
      "Forgone pre-tax savings yield is $0.05.",
    ],
  },
};

/** Same purchase after the NVDA lock is removed. TEST FIXTURE. */
export const nvdaUnlockedFixture: FundingAnalysis = frame(
  "needs_approval",
  "card-unlocked",
  [unlockedCandidate],
  cardTimeline,
  unlockedNodes,
  [],
  "jeronimo-cash-and-tax-lot-sale-3443b263",
);

const stressedCandidate = {
  ...cardCandidate,
  id: "card-stress",
  label: "Card now, sell DROP and ORCH later, after a 20% drop",
  costs: cost(COST_STRESS, TAX_STRESS, YIELD, null),
  flows: [
    laterSale("flow-drop-1029-stress", "jeronimo-drop", 15_000, "2026-10-29"),
    laterSale("flow-drop-1105-stress", "jeronimo-drop", 5_500, "2026-11-05"),
    laterSale("flow-drop-1215-stress", "jeronimo-drop", 11_499, "2026-12-15"),
    laterSale("flow-orch-1215-stress", "jeronimo-orch", 146_501, "2026-12-15"),
    { ...savingsFlow, id: "flow-savings-stress" },
    { ...checkout, id: "flow-card-stress" },
  ],
  portfolioImpact: {
    ...cardCandidate.portfolioImpact,
    notes: ["Illustrative capital-gains tax is $18.94.", "Forgone pre-tax savings yield is $0.05."],
  },
};

/** 20% market drop. Published cost is lower because the gain shrinks. TEST FIXTURE. */
export const marketDropFixture: FundingAnalysis = frame(
  "needs_approval",
  "card-stress",
  [stressedCandidate],
  cardTimeline,
  [...nodes],
  nvdaPolicy,
  "jeronimo-cash-and-tax-lot-sale-00de4595",
);

const debitCandidate = {
  id: "debit-now",
  kind: "cash" as const,
  label: "Pay with debit",
  feasible: false,
  rejectionReasons: [
    {
      code: "settlement_too_late" as const,
      text: "Savings cannot settle before 2026-10-26. The earliest settlement is 2026-10-27, which is after the payment needs the cash.",
    },
    {
      code: "settlement_too_late" as const,
      text: "A sale cannot settle before 2026-10-26. Equity settlement is T+1.",
    },
  ],
  costs: cost(
    null,
    null,
    YIELD,
    "No modeled cash cost is shown because this candidate is not a complete funding path.",
  ),
  checkoutMethod: "debit" as const,
  flows: [
    {
      id: "flow-drop-at-checkout",
      fromNode: "jeronimo-drop",
      toNode: "party-purchase",
      amountCents: 240_000,
      date: "2026-10-26",
      phase: "checkout" as const,
      costCents: 0,
      constraintIds: [],
    },
  ],
  lowestBalance: { accountId: "jeronimo-checking", cents: -290_500, date: "2026-11-06" },
  floorViolations: [
    {
      accountId: "jeronimo-checking",
      date: "2026-10-26",
      balanceCents: -195_000,
      floorCents: 20_000,
      shortfallCents: 215_000,
    },
  ],
  portfolioImpact: emptyImpact([]),
};

/** Debit checkout. The plan lane is empty. TEST FIXTURE. */
export const debitFixture: FundingAnalysis = frame(
  "infeasible",
  null,
  [debitCandidate],
  {
    checkingFloorCents: 20_000,
    savingsFloorCents: 10_000,
    baseline: cardBaseline,
    withPurchase: [
      day("2026-10-24", 45_000, 60_000),
      day("2026-10-26", -195_000, 60_000),
      day("2026-10-30", -285_000, 60_000),
      day("2026-11-06", -290_500, 60_000),
      day("2026-11-13", -170_500, 60_000),
      day("2026-11-18", -208_500, 60_000),
    ],
    withPlan: [],
    markers,
  },
  [...nodes],
  nvdaPolicy,
  "jeronimo-checking-then-savings-51059625",
);
