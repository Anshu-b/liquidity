/**
 * @module
 * Turns a custom situation into the optimizer's general input.
 *
 * No amount is special-cased. Securities borrowing is a modeled line sized
 * from unprotected stock and ETF value times the edited loan-to-value.
 * Property borrowing is a modeled HELOC-style line sized from that property.
 * Crypto is not collateral. Protected holdings are omitted from both.
 * Every account has `executionEnabled: false`.
 */
import type {
  AssetPolicy,
  FinancialAccount,
  Holding,
  Inflow,
  Obligation,
  Property,
} from "@/lib/contracts";
import {
  annualRate,
  assetPolicySchema,
  canonicalInstrumentKey,
  cents,
  isoDate,
} from "@/lib/contracts";
import type { OptimizeInput } from "@/lib/finance/types";
import {
  addScenarioDays,
  addScenarioMonths,
  formatScenarioDate,
  scenarioAsOf,
  scenarioHorizonEnd,
  type CustomHolding,
  type CustomSituation,
} from "@/lib/custom/situation";

const PERSONA_ID = "judge";

/** How a funding source should be named in the results panel. */
export interface SourceLabel {
  label: string;
  kind: "cash" | "sale" | "borrow";
}

/** Books for one custom run, plus the labels the view needs. */
export interface CompiledSituation {
  input: OptimizeInput;
  labels: Record<string, SourceLabel>;
  /** Sum of the obligations the optimizer must cover, in cents. */
  purchaseCents: number;
  /** Parts of `purchaseCents`, in display order. Cents are integers. `dueOn` is the bill date, not settlement. */
  dueLines: { label: string; cents: number; dueOn: string }[];
  /** Assets minus card balances, in cents. The expense is not included. Marks are unstressed. */
  netWorthCents: number;
  obligationCount: number;
}

/**
 * Builds an `OptimizeInput` from a situation that already passed the schema.
 *
 * @param situation - Parsed custom situation. Amounts are cents. Rates are decimals.
 * @param marketShock - `0.25` haircuts marks. `0` leaves them alone. The line's standing 25% covenant still applies.
 * @returns The optimizer input and display labels. Nothing is stored.
 * @throws When a derived policy or date leaves the contract. Callers pass schema-valid input, so this is a programming failure.
 * Side effects: none.
 */
export function compileSituation(
  situation: CustomSituation,
  marketShock: 0 | 0.25,
): CompiledSituation {
  const labels: Record<string, SourceLabel> = {
    checking: { label: "Checking", kind: "cash" },
    savings: { label: "Savings", kind: "cash" },
  };
  const accounts: FinancialAccount[] = [
    {
      id: "checking",
      personaId: PERSONA_ID,
      kind: "checking",
      name: "Checking",
      balanceCents: cents(situation.checkingCents),
      observation: provenance("confirmed"),
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    },
    {
      id: "savings",
      personaId: PERSONA_ID,
      kind: "savings",
      name: "Savings",
      balanceCents: cents(situation.savingsCents),
      apy: annualRate(situation.savingsApy),
      observation: provenance("confirmed"),
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    },
  ];
  const holdings: Holding[] = [];
  const properties: Property[] = [];
  const assetPolicies: AssetPolicy[] = [];
  const collateralIds: string[] = [];
  let collateralCents = 0;

  situation.holdings.forEach((holding, index) => {
    const accountId = `acct-${holding.id}`;
    const display = holding.name;
    if (holding.type === "property") {
      const acquired = acquiredOn(holding);
      properties.push({
        id: `prop-${holding.id}`,
        locationRegion: "scenario-region",
        boughtOn: acquired,
        purchasePriceCents: cents(holding.valueCents),
        outstandingMortgageCents: cents(0),
        estimatedValueCents: cents(holding.valueCents),
        valuationMethod: "scenario_assumption",
        observation: provenance("estimated"),
      });
      accounts.push({
        id: accountId,
        personaId: PERSONA_ID,
        kind: "property",
        name: display,
        marketValueCents: cents(holding.valueCents),
        observation: provenance("estimated"),
        includedInForecast: true,
        fundingEligible: false,
        executionEnabled: false,
      });
      if (!holding.protect && situation.advanced.propertyLtv > 0 && holding.valueCents > 0) {
        const room = scaled(holding.valueCents, situation.advanced.propertyLtv);
        if (room > 0) {
          const lineId = `heloc-${holding.id}`;
          labels[lineId] = { label: `Borrow against ${display}`, kind: "borrow" };
          accounts.push(
            lineAccount(
              lineId,
              `Modeled property line · ${display}`,
              room,
              situation.advanced.propertyApr,
              "heloc",
              situation.advanced.propertyLtv,
              [accountId],
            ),
          );
        }
      }
      return;
    }
    if (holding.type === "other" || holding.valueCents <= 0) {
      accounts.push({
        id: accountId,
        personaId: PERSONA_ID,
        kind: "brokerage",
        name: display,
        marketValueCents: cents(holding.valueCents),
        observation: provenance("estimated"),
        includedInForecast: true,
        fundingEligible: false,
        executionEnabled: false,
      });
      return;
    }
    const symbol = symbolFor(holding.name, index);
    const kind = holding.type === "crypto" ? "crypto" : holding.type;
    accounts.push({
      id: accountId,
      personaId: PERSONA_ID,
      kind: holding.type === "crypto" ? "crypto" : "brokerage",
      name: display,
      marketValueCents: cents(holding.valueCents),
      observation: provenance("estimated"),
      includedInForecast: true,
      fundingEligible: true,
      executionEnabled: false,
    });
    const lotId = `lot-${holding.id}`;
    labels[lotId] = { label: `Sell ${display}`, kind: "sale" };
    holdings.push({
      id: `pos-${holding.id}`,
      accountId,
      assetKind: kind,
      symbol,
      units: "1",
      unitPriceCents: cents(holding.valueCents),
      estimatedMarketValueCents: cents(holding.valueCents),
      lots: [
        {
          id: lotId,
          acquiredOn: acquiredOn(holding),
          quantity: "1",
          remainingCostBasisCents: cents(holding.costBasisCents),
          eligibleForSpecificIdentification: true,
        },
      ],
      collateralPledged: false,
      observation: provenance("estimated"),
    });
    if (holding.protect && kind !== "crypto") {
      assetPolicies.push(protectPolicy(holding, symbol, kind));
    } else if (holding.protect) {
      assetPolicies.push(protectPolicy(holding, symbol, "crypto"));
    }
    if (
      !holding.protect &&
      (holding.type === "stock" || holding.type === "etf") &&
      situation.advanced.securitiesLtv > 0
    ) {
      collateralIds.push(accountId);
      collateralCents += holding.valueCents;
    }
  });

  const securitiesRoom = scaled(collateralCents, situation.advanced.securitiesLtv);
  if (securitiesRoom > 0 && collateralIds.length > 0) {
    labels.sbloc = { label: "Borrow against investments", kind: "borrow" };
    accounts.push(
      lineAccount(
        "sbloc",
        "Modeled securities line",
        securitiesRoom,
        situation.advanced.securitiesApr,
        "sbloc",
        situation.advanced.securitiesLtv,
        collateralIds,
      ),
    );
  }

  for (const card of situation.cards) {
    accounts.push({
      id: card.id,
      personaId: PERSONA_ID,
      kind: "credit_card",
      name: card.name,
      creditLimitCents: cents(card.limitCents),
      availableCreditCents: cents(card.limitCents - card.balanceCents),
      currentBalanceCents: cents(card.balanceCents),
      statementBalanceCents: cents(card.balanceCents),
      apr: annualRate(card.apr),
      dueDate: isoDate(card.dueDate),
      gracePeriodAssumed: true,
      creditFacility: "credit_card",
      observation: provenance("confirmed"),
      includedInForecast: true,
      fundingEligible: false,
      executionEnabled: false,
    });
  }

  const obligations: Obligation[] = [];
  for (const expense of situation.expenses) {
    const dates =
      expense.kind === "recurring"
        ? occurrences(expense.dueDate, expense.frequency)
        : [expense.kind === "card_purchase" ? expense.payoffBy : expense.dueDate];
    dates.forEach((date, index) => {
      const recurring = expense.kind === "recurring";
      obligations.push({
        id: recurring ? `${expense.id}-${index}` : expense.id,
        type: recurring && /rent/i.test(expense.title) ? "rent" : "purchase",
        title: expense.title,
        amountCents: cents(expense.amountCents),
        dueDate: isoDate(date),
        status: "upcoming",
        verified: true,
      });
    });
  }
  for (const card of situation.cards) {
    if (card.balanceCents <= 0) continue;
    obligations.push({
      id: `statement-${card.id}`,
      type: "credit_card_statement",
      title: `${card.name} statement`,
      amountCents: cents(card.balanceCents),
      dueDate: isoDate(card.dueDate),
      status: "upcoming",
      verified: true,
      accountId: card.id,
    });
  }

  const inflows: Inflow[] = [];
  for (const paycheck of situation.paychecks) {
    occurrences(paycheck.nextDate, paycheck.frequency).forEach((date, index) => {
      inflows.push({
        id: `${paycheck.id}-${index}`,
        title: "Paycheck",
        amountCents: cents(paycheck.amountCents),
        expectedOn: isoDate(date),
        verified: false,
      });
    });
  }
  for (const inflow of situation.otherInflows) {
    inflows.push({
      id: inflow.id,
      title: inflow.title,
      amountCents: cents(inflow.amountCents),
      expectedOn: isoDate(inflow.expectedOn),
      verified: inflow.confirmed,
    });
  }

  const purchaseCents = obligations.reduce((sum, obligation) => sum + obligation.amountCents, 0);
  const assetCents = situation.holdings.reduce((sum, holding) => sum + holding.valueCents, 0);
  const debtCents = situation.cards.reduce((sum, card) => sum + card.balanceCents, 0);
  const input: OptimizeInput = {
    asOfDate: isoDate(scenarioAsOf()),
    horizonDays: 180,
    accounts,
    obligations,
    inflows,
    policy: {
      checkingFloorCents: cents(situation.cushionCents),
      savingsFloorCents: cents(0),
      requireApprovalForEveryTransfer: true,
      allowSales: true,
      allowBorrowing: true,
      protectRetirementAccounts: true,
      paymentBufferDays: 2,
      notifyThresholdCents: cents(0),
    },
    transactions: [],
    holdings,
    properties,
    assetPolicies,
    hypotheticalFacilities: [],
    obligationIds: obligations.map((obligation) => obligation.id),
    override: { repaymentMonths: situation.advanced.repaymentMonths },
    createdAt: observedAt(),
    ...(marketShock === 0.25 ? { stressMarketDrop: 0.25 } : {}),
  };

  return {
    input,
    labels,
    purchaseCents,
    dueLines: dueLinesFor(situation),
    netWorthCents: situation.checkingCents + situation.savingsCents + assetCents - debtCents,
    obligationCount: obligations.length,
  };
}

function lineAccount(
  id: string,
  name: string,
  roomCents: number,
  apr: number,
  facility: "sbloc" | "heloc",
  maxLtv: number,
  collateralAccountIds: string[],
): FinancialAccount {
  return {
    id,
    personaId: PERSONA_ID,
    kind: "line_of_credit",
    name,
    creditLimitCents: cents(roomCents),
    availableCreditCents: cents(roomCents),
    outstandingBalanceCents: cents(0),
    apr: annualRate(apr),
    creditFacility: facility,
    creditTerms: {
      rateVariability: "variable",
      maxLtv,
      collateralAccountIds,
    },
    observation: provenance("estimated"),
    includedInForecast: true,
    fundingEligible: true,
    executionEnabled: false,
  };
}

function protectPolicy(
  holding: CustomHolding,
  symbol: string,
  kind: "stock" | "etf" | "crypto",
): AssetPolicy {
  return assetPolicySchema.parse({
    id: `policy-${holding.id}`,
    sessionId: "custom",
    scope: "all_accounts",
    instrumentKey: canonicalInstrumentKey(kind, symbol),
    instrumentKind: kind,
    rule: "never_sell",
    collateralDisposition: "exclude",
    enabled: true,
    createdBy: "user",
    confirmedAt: observedAt(),
    createdAt: observedAt(),
    updatedAt: observedAt(),
    version: 1,
  });
}

function acquiredOn(holding: CustomHolding) {
  if (holding.holdingPeriod === "dated" && holding.purchasedOn) {
    return isoDate(holding.purchasedOn);
  }
  const days = holding.holdingPeriod === "long" ? -500 : -120;
  return isoDate(addScenarioDays(scenarioAsOf(), days));
}

function symbolFor(name: string, index: number): string {
  const cleaned = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const base = (cleaned || "ASSET").slice(0, 12);
  return `${base}${index + 1}`.slice(0, 16);
}

function occurrences(first: string, frequency: "weekly" | "biweekly" | "monthly"): string[] {
  const asOf = scenarioAsOf();
  const horizonEnd = scenarioHorizonEnd(asOf);
  const dates: string[] = [];
  let cursor = first;
  for (let index = 0; index < 16 && cursor <= horizonEnd; index += 1) {
    if (cursor >= asOf) dates.push(cursor);
    cursor =
      frequency === "monthly"
        ? addScenarioMonths(cursor, 1)
        : addScenarioDays(cursor, frequency === "weekly" ? 7 : 14);
  }
  return dates;
}

function scaled(amount: number, ratio: number): number {
  if (amount <= 0 || ratio <= 0) return 0;
  return Math.floor(amount * ratio);
}

function observedAt(): string {
  return `${scenarioAsOf()}T00:00:00.000Z`;
}

/**
 * Names the obligations that add up to the amount due.
 * One-time bills come first, then the card statement, then repeating bills.
 *
 * @param situation - Parsed situation.
 * @returns Lines whose cents sum to the planned obligations. `dueOn` names the bill date. At most 8.
 * Side effects: none.
 */
function dueLinesFor(
  situation: CustomSituation,
): { label: string; cents: number; dueOn: string }[] {
  const singles: { label: string; cents: number; dueOn: string }[] = [];
  const repeating: { label: string; cents: number; dueOn: string }[] = [];
  for (const expense of situation.expenses) {
    if (expense.kind === "recurring") {
      const dates = occurrences(expense.dueDate, expense.frequency);
      if (dates.length === 0) continue;
      repeating.push({
        label: dates.length > 1 ? `${expense.title} ×${dates.length}` : expense.title,
        cents: expense.amountCents * dates.length,
        dueOn: dueSpan(dates),
      });
      continue;
    }
    const date = expense.kind === "card_purchase" ? expense.payoffBy : expense.dueDate;
    singles.push({
      label: expense.title,
      cents: expense.amountCents,
      dueOn: dueSpan([date]),
    });
  }
  const cardCents = situation.cards.reduce((sum, card) => sum + card.balanceCents, 0);
  const lines = [...singles];
  if (cardCents > 0) {
    const dates = situation.cards
      .filter((card) => card.balanceCents > 0)
      .map((card) => card.dueDate);
    lines.push({ label: "Card balance", cents: cardCents, dueOn: dueSpan(dates) });
  }
  lines.push(...repeating);
  return lines.slice(0, 8);
}

/**
 * @param dates - Obligation dates, `YYYY-MM-DD`.
 * @returns A short English span such as `Due December 15, 2026`. Empty input says the date is unset.
 * Side effects: none.
 */
function dueSpan(dates: readonly string[]): string {
  const unique = [...new Set(dates)].sort();
  if (unique.length === 0) return "Due date not set";
  const formatted = unique.map((iso) => formatScenarioDate(iso));
  const first = formatted[0] ?? "";
  const last = formatted[formatted.length - 1] ?? first;
  if (formatted.length === 1) return `Due ${first}`;
  if (formatted.length === 2) return `Due ${first} and ${last}`;
  return `Due ${first} through ${last}`;
}

function provenance(verification: "confirmed" | "estimated") {
  return {
    origin: "manual_demo" as const,
    observedAt: observedAt(),
    verification,
  };
}
