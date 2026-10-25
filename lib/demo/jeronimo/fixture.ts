/**
 * @module
 * Fictional Jeronimo fixture for the group-dinner demo.
 *
 * Not a public persona. `DEMO_PERSONA_IDS` stays `alex` | `jordan`. Session
 * create must not accept `jeronimo` until a later contract change. The finance
 * engine must not import this module. Callers pass `jeronimoPersona` in.
 *
 * Balances are integer cents. Rates are decimal annual rates. Dates are
 * `YYYY-MM-DD`. NVIDIA is protected by a confirmed `never_sell` policy.
 * No securities line is included: none is approved in this fiction.
 * The purchase is not pre-applied. Run it through `evaluateScenarioImpact`
 * with `jeronimoCardPurchase` or `jeronimoDebitPurchase`.
 */
import { assetPolicySchema, type AssetPolicy } from "@/lib/contracts/assetPolicies";
import { purchaseDraftSchema, type PurchaseDraft } from "@/lib/contracts/extension";
import type { ProposedChange } from "@/lib/contracts/scenarioPreview";
import { personaSeedSchema, type PersonaSeed } from "@/lib/demo/schema";

/** Scenario date. Saturday, so the next business day is Monday 2026-10-26. */
export const JERONIMO_AS_OF = "2026-10-24" as const;

/** Group dinner at BJ's Restaurant & Brewhouse, in cents. `$2,400.00`. */
export const JERONIMO_PURCHASE_CENTS = 240_000;

/** Larger dinner used by the purchase-increase stress. `$4,000.00`. */
export const JERONIMO_PURCHASE_INCREASE_CENTS = 400_000;

/** Checking reserve used by the reserve-increase stress. `$400.00`. The seed floor is `$200.00`. */
export const JERONIMO_RAISED_CHECKING_FLOOR_CENTS = 40_000;

/** Paycheck delay, in calendar days, used by the delay stress. */
export const JERONIMO_PAYCHECK_DELAY_DAYS = 14;

/** Lab market haircut. `0.2` is 20%. Not the recorded 25% demo event. */
export const JERONIMO_MARKET_DROP = 0.2 as const;

const OBSERVED_AT = "2026-10-24T00:00:00.000Z";

const confirmed = {
  origin: "scenario" as const,
  observedAt: OBSERVED_AT,
  verification: "confirmed" as const,
};

const estimated = {
  origin: "scenario" as const,
  observedAt: OBSERVED_AT,
  verification: "estimated" as const,
};

/**
 * Jeronimo's books before the group dinner.
 * Checking `$450`, savings `$600`, portfolio `$18,500`.
 * Cash above the floors is `$750`, which cannot cover rent plus the dinner.
 */
export const jeronimoPersona: PersonaSeed = personaSeedSchema.parse({
  schemaVersion: "2026-10-24.1",
  id: "jeronimo",
  displayName: "Jeronimo",
  scenarioLabel: "Group dinner at BJ's Restaurant & Brewhouse",
  asOfDate: JERONIMO_AS_OF,
  summary:
    "Fictional roommate. Checking $450 with a $200 floor, savings $600 with a $100 floor and 3.75% APY, brokerage $18,500. NVDA is never sold. A $2,400 group dinner for about 10 people at BJ's Restaurant & Brewhouse is not yet in the books. Card limit $5,000, current balance $900, issued statement $380 due 2026-11-18, close 2026-10-28, grace assumed. Rent $900 on 2026-11-03 and phone $55 on 2026-11-10. Unverified paycheck $1,200 on 2026-11-13. Lots: NVDA long-term gain, DROP long-term loss, ORCH larger long-term gain, PEAK short-term gain. No approved securities line. Nothing executes.",
  accounts: [
    {
      id: "jeronimo-checking",
      personaId: "jeronimo",
      kind: "checking",
      name: "Checking",
      balanceCents: 45_000,
      institution: "Fictional Community Bank",
      observation: confirmed,
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    },
    {
      id: "jeronimo-savings",
      personaId: "jeronimo",
      kind: "savings",
      name: "Savings",
      balanceCents: 60_000,
      apy: 0.0375,
      institution: "Fictional Community Bank",
      observation: confirmed,
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    },
    {
      id: "jeronimo-card",
      personaId: "jeronimo",
      kind: "credit_card",
      name: "Credit card",
      creditLimitCents: 500_000,
      currentBalanceCents: 90_000,
      statementBalanceCents: 38_000,
      minimumDueCents: 3_500,
      apr: 0.2499,
      dueDate: "2026-11-18",
      statementCloseDate: "2026-10-28",
      gracePeriodAssumed: true,
      creditFacility: "credit_card",
      institution: "Fictional Card Issuer",
      observation: confirmed,
      includedInForecast: true,
      fundingEligible: false,
      executionEnabled: false,
    },
    {
      id: "jeronimo-brokerage",
      personaId: "jeronimo",
      kind: "brokerage",
      name: "Brokerage",
      marketValueCents: 1_850_000,
      institution: "Fictional Brokerage",
      observation: estimated,
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    },
  ],
  holdings: [
    {
      id: "jeronimo-nvda",
      accountId: "jeronimo-brokerage",
      assetKind: "stock",
      symbol: "NVDA",
      units: "35",
      unitPriceCents: 20_000,
      estimatedMarketValueCents: 700_000,
      lots: [
        {
          id: "jeronimo-lot-nvda",
          acquiredOn: "2024-06-03",
          quantity: "35",
          remainingCostBasisCents: 630_000,
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: estimated,
    },
    {
      id: "jeronimo-drop",
      accountId: "jeronimo-brokerage",
      assetKind: "stock",
      symbol: "DROP",
      units: "10",
      unitPriceCents: 4_000,
      estimatedMarketValueCents: 40_000,
      lots: [
        {
          id: "jeronimo-lot-drop",
          acquiredOn: "2024-01-15",
          quantity: "10",
          remainingCostBasisCents: 56_000,
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: estimated,
    },
    {
      id: "jeronimo-orch",
      accountId: "jeronimo-brokerage",
      assetKind: "etf",
      symbol: "ORCH",
      units: "46",
      unitPriceCents: 10_000,
      estimatedMarketValueCents: 460_000,
      lots: [
        {
          id: "jeronimo-lot-orch",
          acquiredOn: "2023-03-01",
          quantity: "46",
          remainingCostBasisCents: 276_000,
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: estimated,
    },
    {
      id: "jeronimo-peak",
      accountId: "jeronimo-brokerage",
      assetKind: "stock",
      symbol: "PEAK",
      units: "26",
      unitPriceCents: 25_000,
      estimatedMarketValueCents: 650_000,
      lots: [
        {
          id: "jeronimo-lot-peak",
          acquiredOn: "2026-08-03",
          quantity: "26",
          remainingCostBasisCents: 300_000,
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: estimated,
    },
  ],
  properties: [],
  obligations: [
    {
      id: "jeronimo-rent",
      type: "rent",
      title: "Rent",
      amountCents: 90_000,
      dueDate: "2026-11-03",
      status: "upcoming",
      verified: true,
    },
    {
      id: "jeronimo-phone",
      type: "utility",
      title: "Phone",
      amountCents: 5_500,
      dueDate: "2026-11-10",
      status: "upcoming",
      verified: true,
    },
    {
      id: "jeronimo-card-statement",
      type: "credit_card_statement",
      title: "Card statement",
      amountCents: 38_000,
      dueDate: "2026-11-18",
      status: "upcoming",
      verified: true,
      minimumPaymentCents: 3_500,
      accountId: "jeronimo-card",
    },
  ],
  inflows: [
    {
      id: "jeronimo-paycheck",
      title: "Paycheck",
      amountCents: 120_000,
      expectedOn: "2026-11-13",
      verified: false,
    },
  ],
  policy: {
    checkingFloorCents: 20_000,
    savingsFloorCents: 10_000,
    requireApprovalForEveryTransfer: true,
    allowSales: true,
    allowBorrowing: false,
    protectRetirementAccounts: true,
    paymentBufferDays: 2,
    notifyThresholdCents: 0,
  },
  transactions: [],
  hypotheticalFacilities: [],
});

/**
 * Confirmed policy: never sell NVIDIA.
 * `sessionId` is fictional fixture identity, not a live demo session.
 */
export const jeronimoNvdaPolicy: AssetPolicy = assetPolicySchema.parse({
  id: "jeronimo-policy-nvda",
  sessionId: "jeronimo-fixture",
  scope: "all_accounts",
  instrumentKey: "US_EQUITY:NVDA",
  instrumentKind: "stock",
  rule: "never_sell",
  collateralDisposition: "exclude",
  enabled: true,
  createdBy: "user",
  confirmedAt: OBSERVED_AT,
  createdAt: OBSERVED_AT,
  updatedAt: OBSERVED_AT,
  version: 1,
});

/** Reviewed dinner draft. The merchant name is fictional scenario copy. */
export const jeronimoPurchase: PurchaseDraft = purchaseDraftSchema.parse({
  merchant: "BJ's Restaurant & Brewhouse",
  siteOrigin: "https://www.bjsrestaurants.com",
  title: "Group dinner for about 10",
  amountCents: JERONIMO_PURCHASE_CENTS,
  currency: "USD",
  amountKind: "user_entered",
  taxAndShippingIncluded: true,
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-26",
});

/** Card checkout. Does not remove checking on 2026-10-26. */
export const jeronimoCardPurchase: ProposedChange = {
  type: "purchase",
  paymentMethod: "credit_card",
  cardAccountId: "jeronimo-card",
  purchase: jeronimoPurchase,
};

/** Debit checkout. Removes checking on 2026-10-26. */
export const jeronimoDebitPurchase: ProposedChange = {
  type: "purchase",
  paymentMethod: "checking",
  purchase: jeronimoPurchase,
};
