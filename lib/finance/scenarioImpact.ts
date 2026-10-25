/**
 * @module
 * Dry-run comparison of a snapshot and a draft change.
 *
 * Wraps `projectDailyBalances`, `optimizeFunding`, and `evaluateFeasibility`.
 * It does not mutate the arguments, write a plan, or read the clock. The same
 * arguments always return the same object, including plan timestamps.
 */
import type {
  FinancialAccount,
  FundingPlan,
  Holding,
  HorizonDays,
  HypotheticalFacility,
  Inflow,
  IsoDate,
  Obligation,
  Policy,
  Property,
  ProposedChange,
  PurchaseDraft,
  PurchaseEffect,
  ScenarioAssumption,
  ScenarioImpact,
  ScenarioMarker,
  Transaction,
  Verification,
  PreviewHorizonDays,
  AssetPolicy,
  AnnualRate,
} from "@/lib/contracts";
import { cents, isoDate } from "@/lib/contracts";
import { addCalendarDays } from "@/lib/finance/dates";
import { evaluateFeasibility } from "@/lib/finance/feasibility";
import { FinanceError } from "@/lib/finance/errors";
import { stableHash } from "@/lib/finance/hash";
import { optimizeFunding } from "@/lib/finance/optimizer";
import { projectDailyBalances } from "@/lib/finance/project";
import { assessSafeToSpend } from "@/lib/finance/safeSpend";
import {
  checkingUncertainty,
  normalizeSnapshot,
  primaryChecking,
  savingsAccounts,
} from "@/lib/finance/snapshot";
import type { OptimizeInput } from "@/lib/finance/types";

/** Estimated length of the next card cycle when the close date does not name a confirmed due date. */
const CARD_CYCLE_DAYS = 30;

const LAB_DROPS = [0, 0.1, 0.2, 0.3] as const;

/**
 * Snapshot the evaluator is allowed to read.
 * Policy is a separate argument so a draft floor cannot be confused with the stored policy.
 * `stressMarketDrop` is the session's already recorded haircut (`0.25` included). It is not a lab slider.
 */
export interface ScenarioSnapshot {
  /** Session counter. Echoed, never incremented. */
  snapshotVersion: number;
  asOfDate: IsoDate;
  /** Engine length. `60` or `180`. A shorter chart slices this run. */
  horizonDays: HorizonDays;
  /** Inclusive day offset of the last returned row. Defaults to `horizonDays`. */
  previewHorizonDays?: PreviewHorizonDays;
  accounts: readonly FinancialAccount[];
  obligations: readonly Obligation[];
  inflows: readonly Inflow[];
  transactions: readonly Transaction[];
  holdings?: readonly Holding[];
  assetPolicies?: readonly AssetPolicy[];
  properties?: readonly Property[];
  hypotheticalFacilities?: readonly HypotheticalFacility[];
  /** When omitted, every unpaid obligation is selected. */
  obligationIds?: readonly string[];
  /** Decimal. `0` when the caller has no recorded market stress. */
  stressMarketDrop?: number;
}

interface Draft {
  accounts: FinancialAccount[];
  obligations: Obligation[];
  inflows: Inflow[];
  transactions: Transaction[];
  policy: Policy;
  stressMarketDrop: number;
  obligationIds: string[];
  assumptions: ScenarioAssumption[];
  warnings: string[];
  purchase: PurchaseEffect | null;
}

/**
 * Compares the current snapshot with a draft change.
 *
 * @param snapshot - Versioned balances, bills, and inflows. Not modified.
 * @param proposedChanges - Draft edits. At most one `purchase`. Amounts are cents. An empty list is the untouched case.
 * @param policy - Stored reserve and permission policy, in cents and business-day buffer. Floor changes overlay a copy.
 * @param asOfDate - Scenario date `YYYY-MM-DD`. Wins over `snapshot.asOfDate` so the caller pins the calendar.
 * @returns Baseline, unfunded, and optimized lanes plus the purchase timing block. `readOnly` is true.
 *   `lanes.optimized` is null when the hypothetical plan is infeasible.
 *   `safeToSpend` is `assessSafeToSpend` on the baseline input and on the draft input. Null means checking is not verified. The amounts are not forecast balances.
 * @throws FinanceError `invalid_scenario` for a bad date, a second purchase, an unknown inflow, or a horizon that is shorter than the preview.
 *   Ledger failures from the wrapped engine propagate unchanged. Nothing is written.
 * Side effects: none.
 */
/**
 * Books after a draft change, before ranking.
 * `baseline` is the snapshot with no change. `hypothetical` is the same books
 * after `proposedChanges`. Amounts are cents. Dates are `YYYY-MM-DD`.
 */
export interface ScenarioOptimizeInputs {
  baseline: OptimizeInput;
  hypothetical: OptimizeInput;
  /** Purchase effect after the draft. Null when the changes include no purchase. */
  purchase: PurchaseEffect | null;
}

/**
 * Applies a draft and returns the optimizer inputs.
 * This is the same draft `evaluateScenarioImpact` ranks, so a later
 * `optimizeFunding` sees the card cycle, the debit, and the floors that preview uses.
 *
 * @param snapshot - Versioned balances. Not modified.
 * @param proposedChanges - Draft edits. At most one purchase. Amounts are cents.
 * @param policy - Reserve and permission policy. Floor changes overlay a copy.
 * @param asOfDate - Scenario date `YYYY-MM-DD`.
 * @returns Baseline and hypothetical optimizer inputs, plus the purchase effect.
 * @throws FinanceError `invalid_scenario` for a bad date, a second purchase, or a preview longer than the horizon.
 * Side effects: none.
 */
export function scenarioOptimizeInputs(
  snapshot: ScenarioSnapshot,
  proposedChanges: readonly ProposedChange[],
  policy: Policy,
  asOfDate: IsoDate,
): ScenarioOptimizeInputs {
  const prepared = prepareScenario(snapshot, proposedChanges, policy, asOfDate);
  return {
    baseline: prepared.baselineInput,
    hypothetical: prepared.hypotheticalInput,
    purchase: prepared.hypothetical.purchase,
  };
}

export function evaluateScenarioImpact(
  snapshot: ScenarioSnapshot,
  proposedChanges: readonly ProposedChange[],
  policy: Policy,
  asOfDate: IsoDate,
): ScenarioImpact {
  const prepared = prepareScenario(snapshot, proposedChanges, policy, asOfDate);
  const asOf = prepared.asOf;
  const horizon = prepared.horizon;
  const preview = prepared.preview;
  const baseline = prepared.baseline;
  const hypothetical = prepared.hypothetical;
  const baselineInput = prepared.baselineInput;
  const hypotheticalInput = prepared.hypotheticalInput;
  const beforeSafe = assessSafeToSpend(baselineInput);
  const afterSafe = assessSafeToSpend(hypotheticalInput);
  const uncertainty = checkingUncertainty(normalizeSnapshot(baselineInput));
  const baselineDecision = optimizeFunding(baselineInput);
  const hypotheticalDecision = optimizeFunding(hypotheticalInput);
  const disruptedFull = uncertainty.length
    ? []
    : projectDailyBalances({
        ...hypotheticalInput,
        plannedActions: [],
        explainedLane: "conditional",
      });

  const baselineLane = uncertainty.length
    ? []
    : sliceLane(baselineDecision.forecast, asOf, preview);
  const disrupted = sliceLane(disruptedFull, asOf, preview);
  const feasible = hypotheticalDecision.plan.status !== "infeasible";
  const optimized =
    !feasible || uncertainty.length
      ? null
      : sliceLane(hypotheticalDecision.forecast, asOf, preview);

  const assumptions = uniqueAssumptions([
    ...baseline.assumptions,
    ...hypothetical.assumptions,
    assumption(
      "hypothetical-not-executed",
      "This preview does not save a plan, approve a transfer, or move money.",
      "confirmed",
    ),
    ...(preview < horizon
      ? [
          assumption(
            "preview-horizon-slice",
            `The chart keeps ${preview} days. The engine still ran ${horizon} days and dropped the tail.`,
            "confirmed",
          ),
        ]
      : []),
  ]);

  const purchase = affordPurchase(
    hypothetical.purchase,
    feasible,
    hypotheticalDecision.plan,
    disrupted,
  );
  const comparison = buildComparison(
    baselineLane,
    disrupted,
    optimized,
    baseline.policy,
    hypothetical.policy,
    baselineDecision.plan,
    hypotheticalDecision.plan,
    hypotheticalInput,
  );
  const markers = buildMarkers(
    baseline,
    hypothetical,
    baselineDecision.plan,
    feasible ? hypotheticalDecision.plan : null,
  );
  const checking = primaryChecking(hypothetical.accounts);
  const savings = savingsAccounts(hypothetical.accounts)[0];

  const impact: ScenarioImpact = {
    readOnly: true,
    snapshotVersion: snapshot.snapshotVersion,
    scenarioHash: stableHash({
      asOfDate: asOf,
      engineHorizonDays: horizon,
      previewHorizonDays: preview,
      policy,
      stressMarketDrop: snapshot.stressMarketDrop ?? 0,
      changes: proposedChanges,
      baselineForecastHash: baselineDecision.plan.forecastHash,
      hypotheticalForecastHash: hypotheticalDecision.plan.forecastHash,
    }),
    asOfDate: asOf,
    previewHorizonDays: preview,
    engineHorizonDays: horizon,
    uncertainty: [...uncertainty],
    warnings: uniqueSorted([...baseline.warnings, ...hypothetical.warnings]),
    assumptions,
    changes: proposedChanges.map((change) => ({ ...change })),
    purchase,
    reserves: {
      checkingAccountId: checking?.id ?? null,
      savingsAccountId: savings?.id ?? null,
      baselineCheckingFloorCents: baseline.policy.checkingFloorCents,
      baselineSavingsFloorCents: baseline.policy.savingsFloorCents,
      checkingFloorCents: hypothetical.policy.checkingFloorCents,
      savingsFloorCents: hypothetical.policy.savingsFloorCents,
    },
    markers,
    lanes: {
      baseline: baselineLane,
      disrupted,
      optimized,
    },
    comparison,
    safeToSpend: {
      beforeCents: beforeSafe.amountCents,
      afterCents: afterSafe.amountCents,
    },
    strategy: {
      feasible,
      optimizedAvailable: optimized !== null,
      persisted: false,
      baselinePlan: baselineDecision.plan,
      hypotheticalPlan: hypotheticalDecision.plan,
      excludedInstruments: hypotheticalDecision.excludedInstruments,
      baselineForecastHash: baselineDecision.plan.forecastHash,
      hypotheticalForecastHash: hypotheticalDecision.plan.forecastHash,
    },
  };
  return impact;
}

function applyChange(
  draft: Draft,
  change: ProposedChange,
  asOf: IsoDate,
  horizonEnd: IsoDate,
): void {
  switch (change.type) {
    case "payroll_delay":
      applyPayroll(draft, change.days, change.inflowId, asOf);
      return;
    case "checking_floor":
      draft.policy = { ...draft.policy, checkingFloorCents: cents(change.checkingFloorCents) };
      return;
    case "savings_floor":
      draft.policy = { ...draft.policy, savingsFloorCents: cents(change.savingsFloorCents) };
      return;
    case "expense":
      applyDebit(draft, {
        amountCents: change.amountCents,
        purchaseOn: change.dueOn,
        title: cleanLabel(change.title, "Proposed expense"),
        idPrefix: "scn-expense",
        asOf,
        horizonEnd,
      });
      return;
    case "market_stress":
      if (!LAB_DROPS.some((drop) => Object.is(drop, change.dropRatio))) {
        throw new FinanceError("invalid_scenario", "Market stress must be 0, 0.1, 0.2, or 0.3.");
      }
      draft.stressMarketDrop = change.dropRatio;
      draft.assumptions.push(
        assumption(
          "market-stress-applied",
          `Sale proceeds and collateral marks are haircut by ${change.dropRatio} in this draft only.`,
          "estimated",
        ),
      );
      return;
    case "borrowing_apr":
      applyApr(draft, change.annualRate, change.accountId);
      return;
    case "purchase":
      applyPurchase(draft, change, asOf, horizonEnd);
      return;
    default: {
      const unreachable: never = change;
      throw new FinanceError("invalid_scenario", `Unknown change ${String(unreachable)}.`);
    }
  }
}

function applyPayroll(
  draft: Draft,
  days: number,
  inflowId: string | undefined,
  asOf: IsoDate,
): void {
  if (!Number.isInteger(days) || days < 0 || days > 14) {
    throw new FinanceError(
      "invalid_scenario",
      "Payroll delay must be an integer from 0 to 14 days.",
    );
  }
  if (days === 0) return;
  const target = inflowId
    ? draft.inflows.find((inflow) => inflow.id === inflowId)
    : earliestUnverified(draft.inflows);
  if (!target) {
    throw new FinanceError(
      "invalid_scenario",
      inflowId ? `Inflow ${inflowId} was not found.` : "No unverified inflow can be delayed.",
    );
  }
  const expectedOn = addCalendarDays(target.expectedOn, days);
  draft.inflows = draft.inflows.map((inflow) =>
    inflow.id === target.id ? { ...inflow, expectedOn, verified: inflow.verified } : inflow,
  );
  if (expectedOn < asOf) {
    throw new FinanceError(
      "invalid_scenario",
      "Payroll delay moved the inflow before the as-of date.",
    );
  }
  draft.assumptions.push(
    assumption(
      "payroll-delay-moves-expected-date-only",
      `Paycheck ${target.id} is expected on ${expectedOn}. It stays unverified and is not added to confirmed cash.`,
      "expected",
    ),
  );
}

function applyApr(draft: Draft, rate: AnnualRate, accountId: string | undefined): void {
  const targets = draft.accounts.filter((account) => {
    if (accountId && account.id !== accountId) return false;
    return account.apr !== undefined;
  });
  if (accountId && !draft.accounts.some((account) => account.id === accountId)) {
    throw new FinanceError("invalid_scenario", `Account ${accountId} was not found.`);
  }
  if (targets.length === 0) {
    draft.warnings.push("borrowing_apr_not_configured");
    draft.assumptions.push(
      assumption(
        "borrowing-apr-not-configured",
        "No account already carries an APR, so none was invented.",
        "unavailable",
      ),
    );
    return;
  }
  const next = rate;
  draft.accounts = draft.accounts.map((account) =>
    targets.some((target) => target.id === account.id) ? { ...account, apr: next } : account,
  );
  draft.assumptions.push(
    assumption(
      "borrowing-apr-adjusted",
      `APR on ${targets.map((account) => account.id).join(", ")} is ${rate} for this draft only.`,
      "estimated",
    ),
  );
}

function notePurchaseDraft(draft: Draft, purchase: PurchaseDraft): void {
  if (purchase.taxAndShippingIncluded === "unknown") {
    draft.warnings.push("tax_and_shipping_unknown");
    draft.assumptions.push(
      assumption(
        "tax-and-shipping-unknown",
        "The reviewed amount does not say whether tax and shipping are included. None were added.",
        "unavailable",
      ),
    );
  } else if (purchase.taxAndShippingIncluded === false) {
    draft.warnings.push("tax_and_shipping_excluded");
    draft.assumptions.push(
      assumption(
        "tax-and-shipping-excluded",
        "The reviewed amount excludes tax and shipping. They were not added.",
        "estimated",
      ),
    );
  }
  if (purchase.confidence === "needs_confirmation") {
    draft.warnings.push("amount_needs_confirmation");
    draft.assumptions.push(
      assumption(
        "amount-needs-confirmation",
        "The reviewed amount was flagged as needing confirmation. The cents were not replaced.",
        "estimated",
      ),
    );
  }
  if (purchase.amountKind === "item_price" || purchase.amountKind === "subtotal") {
    draft.assumptions.push(
      assumption(
        "purchase-amount-kind",
        `The reviewed amount is a ${purchase.amountKind === "item_price" ? "item price" : "subtotal"}. It was not expanded into a checkout total.`,
        "estimated",
      ),
    );
  }
}

function applyPurchase(
  draft: Draft,
  change: Extract<ProposedChange, { type: "purchase" }>,
  asOf: IsoDate,
  horizonEnd: IsoDate,
): void {
  const reviewed = change.purchase;
  const amountCents = reviewed.amountCents;
  const purchaseOn = parseDate(reviewed.intendedPurchaseOn);
  const merchant = reviewed.merchant;
  const payBy = change.paymentMethod === "checking" ? "debit" : change.paymentMethod;
  notePurchaseDraft(draft, reviewed);
  assertInHorizon(purchaseOn, asOf, horizonEnd, "Purchase date");
  const existingObligations = draft.obligations.map((obligation) => ({
    id: obligation.id,
    amountCents: obligation.amountCents,
    dueDate: obligation.dueDate,
    title: obligation.title,
  }));
  if (!payBy) {
    draft.warnings.push("payment_method_required");
    draft.assumptions.push(
      assumption(
        "payment-method-required",
        "No checking or credit-card method was selected, so the purchase was not applied.",
        "unavailable",
      ),
    );
    draft.purchase = {
      method: "unspecified",
      applied: false,
      affordability: "insufficient_data",
      rejectionReasons: ["payment_method_required"],
      cardCapacity: "unknown",
      immediate: {},
      paymentTiming: {
        existingStatementDueCents: null,
        existingStatementDueOn: null,
        existingStatementUnchanged: true,
        projectedPurchasePayableOn: null,
        timingConfidence: "unknown",
      },
      newObligationId: null,
      existingObligations,
    };
    return;
  }
  if (payBy === "debit") {
    const title = cleanLabel(merchant, "Debit purchase");
    applyDebit(draft, {
      amountCents,
      purchaseOn,
      title,
      idPrefix: "scn-debit",
      asOf,
      horizonEnd,
    });
    const applied =
      draft.transactions.some((transaction) => transaction.id.startsWith("scn-debit")) ||
      draft.obligations.some((obligation) => obligation.id.startsWith("scn-debit"));
    draft.purchase = {
      method: "debit",
      applied,
      affordability: "tradeoffs",
      rejectionReasons: applied ? [] : ["checking_account_missing"],
      cardCapacity: "not_applicable",
      immediate: applied ? { debitCashDeltaCents: cents(-amountCents) } : {},
      paymentTiming: {
        existingStatementDueCents: null,
        existingStatementDueOn: null,
        existingStatementUnchanged: true,
        projectedPurchasePayableOn: applied ? purchaseOn : null,
        timingConfidence: applied ? "confirmed" : "unknown",
      },
      newObligationId: null,
      existingObligations,
    };
    if (applied) {
      draft.assumptions.push(
        assumption(
          "debit-purchase-leaves-checking-on-purchase-date",
          `Debit ${title} removes ${amountCents} cents from checking on ${purchaseOn} and does not create a card bill.`,
          "estimated",
        ),
      );
    }
    return;
  }

  const card = selectCard(draft.accounts, change.cardAccountId);
  const issued = draft.obligations.filter(
    (obligation) =>
      obligation.type === "credit_card_statement" &&
      obligation.status !== "paid" &&
      (card ? obligation.accountId === card.id : true),
  );
  const issuedTotal = issued.reduce((sum, obligation) => sum + obligation.amountCents, 0);
  const issuedDue = issued.map((obligation) => obligation.dueDate).sort()[0] ?? null;
  if (!card) {
    draft.warnings.push("credit_card_missing");
    draft.purchase = rejectedCard(existingObligations, ["credit_card_missing"], issued, "unknown");
    return;
  }
  const capacity = cardCapacity(card, amountCents);
  if (capacity.derived && capacity.capacity !== "unknown") {
    draft.assumptions.push(
      assumption(
        "card-available-credit-is-limit-minus-current",
        "Available credit is the limit minus the current balance. No separate available-credit field was stored.",
        "estimated",
      ),
    );
  }
  if (capacity.capacity === "insufficient") {
    draft.warnings.push("card_available_credit_insufficient");
    draft.purchase = rejectedCard(
      existingObligations,
      ["card_available_credit_insufficient"],
      issued,
      "insufficient",
    );
    return;
  }
  if (capacity.capacity === "unknown") {
    draft.warnings.push("card_available_credit_unknown");
  }

  const timing = cardPayable(card, issued.length > 0, purchaseOn);
  draft.assumptions.push(
    assumption(
      "issued-statement-excludes-new-purchase",
      "A new card purchase is not added to a statement that is already issued.",
      "confirmed",
    ),
  );
  draft.assumptions.push(
    assumption(
      "credit-purchase-does-not-leave-checking-immediately",
      "Card spend does not leave checking on the purchase date. Repayment is a later cash obligation, once.",
      "estimated",
    ),
  );
  if (card.gracePeriodAssumed === true) {
    draft.assumptions.push(
      assumption(
        "grace-period-assumed",
        "The card's stored terms assume a grace period. Interest is not added to the cash forecast.",
        "estimated",
      ),
    );
  } else if (card.gracePeriodAssumed === false) {
    draft.assumptions.push(
      assumption(
        "grace-period-not-assumed",
        "The card is revolving. The cash forecast still pays the purchase principal once. Interest stays in the plan cost.",
        "estimated",
      ),
    );
  } else {
    draft.warnings.push("grace_period_unknown");
    draft.assumptions.push(
      assumption(
        "grace-period-unknown",
        "No grace-period flag was stored, so none was invented.",
        "unavailable",
      ),
    );
  }

  let newObligationId: string | null = null;
  if (timing.payableOn && timing.confidence !== "unknown") {
    if (timing.confidence === "estimated") {
      draft.assumptions.push(
        assumption(
          "estimated-card-cycle-30-days",
          `The next card due date is ${CARD_CYCLE_DAYS} calendar days after ${card.dueDate ?? "the known due date"}. That cycle length is estimated.`,
          "estimated",
        ),
      );
    }
    if (timing.payableOn > horizonEnd) {
      draft.warnings.push("card_payable_outside_horizon");
    }
    const id = scopedId(
      "scn-card",
      stableHash({
        amount: amountCents,
        purchaseOn,
        cardId: card.id,
      }),
    );
    newObligationId = id;
    draft.obligations = [
      ...draft.obligations,
      {
        id,
        type: "credit_card_statement",
        title: cleanLabel(merchant, "Card purchase"),
        amountCents: cents(amountCents),
        dueDate: timing.payableOn,
        status: "upcoming",
        verified: timing.confidence === "confirmed",
        accountId: card.id,
      },
    ];
    if (!draft.obligationIds.includes(id)) draft.obligationIds = [...draft.obligationIds, id];
  } else {
    draft.warnings.push("card_due_date_unknown");
    draft.assumptions.push(
      assumption(
        "card-due-date-unknown",
        "The card has no due date, so the purchase was not given a confirmed repayment day.",
        "unavailable",
      ),
    );
  }

  draft.accounts = draft.accounts.map((account) => {
    if (account.id !== card.id) return account;
    const next: FinancialAccount = { ...account };
    if (account.currentBalanceCents !== undefined) {
      next.currentBalanceCents = cents(account.currentBalanceCents + amountCents);
    }
    if (capacity.available !== null) {
      next.availableCreditCents = cents(capacity.available - amountCents);
    }
    return next;
  });

  draft.purchase = {
    method: "credit_card",
    applied: true,
    affordability: capacity.capacity === "unknown" ? "insufficient_data" : "tradeoffs",
    rejectionReasons: [],
    cardCapacity: capacity.capacity,
    immediate:
      capacity.available === null ? {} : { cardAvailableCreditDeltaCents: cents(-amountCents) },
    paymentTiming: {
      existingStatementDueCents: issued.length ? cents(issuedTotal) : null,
      existingStatementDueOn: issuedDue,
      existingStatementUnchanged: true,
      projectedPurchasePayableOn: timing.payableOn,
      timingConfidence: timing.confidence,
    },
    newObligationId,
    existingObligations,
  };
}

function applyDebit(
  draft: Draft,
  input: {
    amountCents: number;
    purchaseOn: IsoDate;
    title: string;
    idPrefix: string;
    asOf: IsoDate;
    horizonEnd: IsoDate;
  },
): void {
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 0) {
    throw new FinanceError(
      "invalid_scenario",
      "Expense amount must be a non-negative number of cents.",
    );
  }
  if (input.amountCents === 0) return;
  const purchaseOn = parseDate(input.purchaseOn);
  assertInHorizon(purchaseOn, input.asOf, input.horizonEnd, "Expense date");
  const checking = primaryChecking(draft.accounts);
  if (!checking) {
    draft.warnings.push("checking_account_missing");
    return;
  }
  const id = scopedId(
    input.idPrefix,
    stableHash({
      amount: input.amountCents,
      purchaseOn,
      accountId: checking.id,
      title: input.title,
    }),
  );
  if (purchaseOn === input.asOf) {
    draft.obligations = [
      ...draft.obligations,
      {
        id,
        type: "purchase",
        title: input.title,
        amountCents: cents(input.amountCents),
        dueDate: purchaseOn,
        status: "upcoming",
        verified: true,
      },
    ];
    if (!draft.obligationIds.includes(id)) draft.obligationIds = [...draft.obligationIds, id];
    return;
  }
  const personaId = checking.personaId;
  draft.transactions = [
    ...draft.transactions,
    {
      id,
      personaId,
      bookedOn: purchaseOn,
      eventPriority: 40,
      description: input.title,
      kind: "expense",
      legs: [
        {
          id: scopedId(`${id}-leg`, "checking"),
          accountId: checking.id,
          amountCents: cents(-input.amountCents),
          memo: input.title,
        },
      ],
      observation: {
        origin: "scenario",
        observedAt: `${input.asOf}T00:00:00.000Z`,
        verification: "estimated",
      },
    },
  ];
}

function rejectedCard(
  existingObligations: PurchaseEffect["existingObligations"],
  reasons: string[],
  issued: readonly Obligation[],
  capacity: PurchaseEffect["cardCapacity"],
): PurchaseEffect {
  const issuedTotal = issued.reduce((sum, obligation) => sum + obligation.amountCents, 0);
  return {
    method: "credit_card",
    applied: false,
    affordability: "not_safely_funded",
    rejectionReasons: [...reasons].sort(),
    cardCapacity: capacity,
    immediate: {},
    paymentTiming: {
      existingStatementDueCents: issued.length ? cents(issuedTotal) : null,
      existingStatementDueOn: issued.map((obligation) => obligation.dueDate).sort()[0] ?? null,
      existingStatementUnchanged: true,
      projectedPurchasePayableOn: null,
      timingConfidence: "unknown",
    },
    newObligationId: null,
    existingObligations,
  };
}

/**
 * Dates the card repayment.
 *
 * A purchase on or before `statementCloseDate` joins that cycle's due date even
 * when an unpaid statement balance is already on the books. The issued balance
 * is not increased. A purchase after the close, or a card with no close date
 * and an existing statement, is payable `CARD_CYCLE_DAYS` after the known due
 * date. That 30-day step is an estimate.
 *
 * @param card - Card account. `dueDate` and `statementCloseDate` are `YYYY-MM-DD`.
 * @param issued - True when an unpaid statement obligation already exists for this card.
 * @param purchaseOn - Checkout date.
 * @returns The payable date and whether it came from a stored cycle or an estimate.
 *   `payableOn` is null when the card has no due date. No date is invented.
 * Side effects: none.
 */
function cardPayable(
  card: FinancialAccount,
  issued: boolean,
  purchaseOn: IsoDate,
): { payableOn: IsoDate | null; confidence: "confirmed" | "estimated" | "unknown" } {
  const close = card.statementCloseDate;
  const due = card.dueDate;
  if (close && due && purchaseOn <= close) {
    return { payableOn: due, confidence: "confirmed" };
  }
  if (!due) return { payableOn: null, confidence: "unknown" };
  if (!issued && !close) {
    return { payableOn: due, confidence: "estimated" };
  }
  return { payableOn: addCalendarDays(due, CARD_CYCLE_DAYS), confidence: "estimated" };
}

function cardCapacity(
  card: FinancialAccount,
  amount: number,
): {
  capacity: "sufficient" | "insufficient" | "unknown";
  available: number | null;
  derived: boolean;
} {
  if (card.availableCreditCents !== undefined) {
    return {
      capacity: amount <= card.availableCreditCents ? "sufficient" : "insufficient",
      available: card.availableCreditCents,
      derived: false,
    };
  }
  if (card.creditLimitCents !== undefined && card.currentBalanceCents !== undefined) {
    const available = card.creditLimitCents - card.currentBalanceCents;
    return {
      capacity: amount <= available ? "sufficient" : "insufficient",
      available,
      derived: true,
    };
  }
  return { capacity: "unknown", available: null, derived: false };
}

function selectCard(
  accounts: readonly FinancialAccount[],
  cardAccountId: string | undefined,
): FinancialAccount | undefined {
  const cards = accounts
    .filter((account) => account.kind === "credit_card" && account.includedInForecast)
    .sort((left, right) => left.id.localeCompare(right.id));
  if (cardAccountId) return cards.find((account) => account.id === cardAccountId);
  return cards[0];
}

function affordPurchase(
  purchase: PurchaseEffect | null,
  feasible: boolean,
  plan: FundingPlan,
  disrupted: ScenarioImpact["lanes"]["disrupted"],
): PurchaseEffect | null {
  if (!purchase || !purchase.applied) return purchase;
  if (purchase.cardCapacity === "unknown") {
    return { ...purchase, affordability: "insufficient_data" };
  }
  if (!feasible) return { ...purchase, affordability: "not_safely_funded" };
  const short = disrupted.some(
    (day) => day.checkingClosingCents < 0 || day.policyBreaches.length > 0,
  );
  if (
    short ||
    plan.status === "conditional" ||
    plan.actions.some((action) => action.kind !== "checking_cash")
  ) {
    return { ...purchase, affordability: "tradeoffs" };
  }
  return { ...purchase, affordability: "covered" };
}

function buildComparison(
  baseline: ScenarioImpact["lanes"]["baseline"],
  disrupted: ScenarioImpact["lanes"]["disrupted"],
  optimized: ScenarioImpact["lanes"]["optimized"],
  baselinePolicy: Policy,
  hypotheticalPolicy: Policy,
  baselinePlan: FundingPlan,
  hypotheticalPlan: FundingPlan,
  hypotheticalInput: OptimizeInput,
): ScenarioImpact["comparison"] {
  const baselineMin = minChecking(baseline);
  const disruptedMin = minChecking(disrupted);
  const optimizedMin = optimized ? minChecking(optimized) : null;
  const feasible = hypotheticalPlan.status !== "infeasible";
  const uncovered = feasible
    ? null
    : evaluateFeasibility(hypotheticalPlan, hypotheticalInput, hypotheticalPolicy).uncoveredCents;
  const violations = uniqueSorted([
    ...disrupted.flatMap((day) => day.policyBreaches),
    ...(optimized ? optimized.flatMap((day) => day.policyBreaches) : []),
  ]);
  return {
    baselineMinCheckingCents: baselineMin === null ? null : cents(baselineMin),
    hypotheticalMinCheckingCents: disruptedMin === null ? null : cents(disruptedMin),
    optimizedMinCheckingCents: optimizedMin === null ? null : cents(optimizedMin),
    baselineReserveHeadroomCents:
      baselineMin === null ? null : cents(baselineMin - baselinePolicy.checkingFloorCents),
    hypotheticalReserveHeadroomCents:
      disruptedMin === null ? null : cents(disruptedMin - hypotheticalPolicy.checkingFloorCents),
    optimizedReserveHeadroomCents:
      optimizedMin === null ? null : cents(optimizedMin - hypotheticalPolicy.checkingFloorCents),
    billsCoveredBaseline: covered(baseline),
    billsCoveredHypothetical: covered(disrupted),
    billsCoveredOptimized: optimized ? covered(optimized) : null,
    incrementalFundingNeededCents: feasible
      ? cents(raised(hypotheticalPlan) - raised(baselinePlan))
      : uncovered,
    baselineRaisedCents: cents(raised(baselinePlan)),
    hypotheticalRaisedCents: feasible ? cents(raised(hypotheticalPlan)) : null,
    estimatedCostCents: feasible ? hypotheticalPlan.estimatedCostCents : null,
    policyViolations: violations,
    firstPotentialShortfallOn: firstShortfall(disrupted, hypotheticalPolicy.checkingFloorCents),
  };
}

function buildMarkers(
  baseline: Draft,
  hypothetical: Draft,
  baselinePlan: FundingPlan,
  optimizedPlan: FundingPlan | null,
): ScenarioMarker[] {
  const markers: ScenarioMarker[] = [];
  for (const inflow of baseline.inflows) {
    const other = hypothetical.inflows.find((candidate) => candidate.id === inflow.id);
    const date = inflow.receivedOn ?? inflow.expectedOn;
    const otherDate = other ? (other.receivedOn ?? other.expectedOn) : date;
    markers.push(
      marker({
        id: `in-b-${inflow.id}`,
        date,
        amountCents: inflow.amountCents,
        title: inflow.title,
        source: "inflow",
        verification: inflow.verified || inflow.receivedOn ? "confirmed" : "expected",
        lane: otherDate === date ? "shared" : "baseline",
        account: "checking",
      }),
    );
    if (other && otherDate !== date) {
      markers.push(
        marker({
          id: `in-d-${other.id}`,
          date: otherDate,
          amountCents: other.amountCents,
          title: other.title,
          source: "inflow",
          verification: other.verified ? "confirmed" : "expected",
          lane: "disrupted",
          account: "checking",
        }),
      );
    }
  }
  const baselineIds = new Set(baseline.obligations.map((obligation) => obligation.id));
  for (const obligation of hypothetical.obligations) {
    const previous = baseline.obligations.find((candidate) => candidate.id === obligation.id);
    const lane = !previous || previous.dueDate !== obligation.dueDate ? "disrupted" : "shared";
    if (!baselineIds.has(obligation.id) || lane === "disrupted") {
      markers.push(obligationMarker(obligation, lane));
    } else {
      markers.push(obligationMarker(obligation, "shared"));
    }
  }
  for (const action of baselinePlan.actions) {
    if (action.kind === "checking_cash") continue;
    markers.push(actionMarker(action, "baseline", baselinePlan.id));
  }
  if (optimizedPlan) {
    for (const action of optimizedPlan.actions) {
      if (action.kind === "checking_cash") continue;
      markers.push(actionMarker(action, "optimized", optimizedPlan.id));
    }
  }
  for (const transaction of hypothetical.transactions) {
    if (!transaction.id.startsWith("scn-debit") && !transaction.id.startsWith("scn-expense"))
      continue;
    const amount = transaction.legs.reduce((sum, leg) => sum + Math.abs(leg.amountCents), 0);
    markers.push(
      marker({
        id: `buy-${transaction.id}`,
        date: transaction.bookedOn,
        amountCents: amount,
        title: transaction.description,
        source: "purchase",
        verification: "estimated",
        lane: "disrupted",
        account: "checking",
      }),
    );
  }
  return markers.sort(
    (left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
  );
}

function obligationMarker(obligation: Obligation, lane: ScenarioMarker["lane"]): ScenarioMarker {
  return marker({
    id: `ob-${lane.slice(0, 1)}-${obligation.id}`,
    date: obligation.dueDate,
    amountCents: obligation.amountCents,
    title: obligation.title,
    source: obligation.id.startsWith("scn-card") ? "purchase" : "obligation",
    verification: obligation.verified ? "confirmed" : "estimated",
    lane,
    account: obligation.type === "credit_card_statement" ? "credit_card" : "checking",
  });
}

function actionMarker(
  action: FundingPlan["actions"][number],
  lane: "baseline" | "optimized",
  planId: string,
): ScenarioMarker {
  return marker({
    id: `${lane.slice(0, 1)}-${action.id}`,
    date: action.expectedSettlementOn,
    amountCents: action.amountCents,
    title: action.kind,
    source: "funding_action",
    verification: "estimated",
    lane,
    account: action.kind === "savings_transfer" ? "savings" : "checking",
    planId,
  });
}

function marker(input: {
  id: string;
  date: IsoDate;
  amountCents: number;
  title: string;
  source: ScenarioMarker["source"];
  verification: Verification;
  lane: ScenarioMarker["lane"];
  account: ScenarioMarker["account"];
  planId?: string;
}): ScenarioMarker {
  const row: ScenarioMarker = {
    id: scopedId("m", input.id),
    date: input.date,
    amountCents: cents(input.amountCents),
    title: input.title.slice(0, 120),
    source: input.source,
    verification: input.verification,
    lane: input.lane,
    account: input.account,
  };
  if (input.planId) row.planId = input.planId;
  return row;
}

interface PreparedScenario {
  asOf: IsoDate;
  horizon: HorizonDays;
  preview: PreviewHorizonDays;
  baseline: Draft;
  hypothetical: Draft;
  baselineInput: OptimizeInput;
  hypotheticalInput: OptimizeInput;
}

function prepareScenario(
  snapshot: ScenarioSnapshot,
  proposedChanges: readonly ProposedChange[],
  policy: Policy,
  asOfDate: IsoDate,
): PreparedScenario {
  const asOf = parseDate(asOfDate);
  const horizon = snapshot.horizonDays;
  const preview = snapshot.previewHorizonDays ?? horizon;
  if (preview > horizon) {
    throw new FinanceError(
      "invalid_scenario",
      `Preview horizon ${preview} is longer than the engine horizon ${horizon}.`,
    );
  }
  if (proposedChanges.length > 8) {
    throw new FinanceError("invalid_scenario", "A preview accepts at most 8 changes.");
  }
  if (proposedChanges.filter((change) => change.type === "purchase").length > 1) {
    throw new FinanceError("invalid_scenario", "Only one purchase change is applied per preview.");
  }
  const horizonEnd = addCalendarDays(asOf, horizon);
  const baseline = copyDraft(snapshot, policy);
  const hypothetical = copyDraft(snapshot, policy);
  for (const change of proposedChanges) {
    applyChange(hypothetical, change, asOf, horizonEnd);
  }
  const createdAt = `${asOf}T00:00:00.000Z`;
  return {
    asOf,
    horizon,
    preview,
    baseline,
    hypothetical,
    baselineInput: toInput(snapshot, baseline, asOf, horizon, createdAt),
    hypotheticalInput: toInput(snapshot, hypothetical, asOf, horizon, createdAt),
  };
}

function toInput(
  snapshot: ScenarioSnapshot,
  draft: Draft,
  asOf: IsoDate,
  horizon: HorizonDays,
  createdAt: string,
): OptimizeInput {
  return {
    asOfDate: asOf,
    horizonDays: horizon,
    accounts: draft.accounts,
    obligations: draft.obligations,
    inflows: draft.inflows,
    policy: draft.policy,
    transactions: draft.transactions,
    holdings: snapshot.holdings ?? [],
    assetPolicies: snapshot.assetPolicies ?? [],
    properties: snapshot.properties ?? [],
    hypotheticalFacilities: snapshot.hypotheticalFacilities ?? [],
    obligationIds: draft.obligationIds,
    stressMarketDrop: draft.stressMarketDrop,
    createdAt,
    explainedLane: "conditional",
  };
}

function copyDraft(snapshot: ScenarioSnapshot, policy: Policy): Draft {
  const unpaid = snapshot.obligations
    .filter((obligation) => obligation.status !== "paid")
    .map((obligation) => obligation.id);
  return {
    accounts: snapshot.accounts.map(copyAccount),
    obligations: snapshot.obligations.map((obligation) => ({ ...obligation })),
    inflows: snapshot.inflows.map((inflow) => ({ ...inflow })),
    transactions: snapshot.transactions.map((transaction) => ({
      ...transaction,
      legs: transaction.legs.map((leg) => ({ ...leg })),
      observation: { ...transaction.observation },
    })),
    policy: { ...policy },
    stressMarketDrop: snapshot.stressMarketDrop ?? 0,
    obligationIds: snapshot.obligationIds ? [...snapshot.obligationIds] : unpaid,
    assumptions: [],
    warnings: [],
    purchase: null,
  };
}

function copyAccount(account: FinancialAccount): FinancialAccount {
  const copy: FinancialAccount = { ...account, observation: { ...account.observation } };
  if (account.creditTerms) {
    copy.creditTerms = { ...account.creditTerms };
    if (account.creditTerms.collateralAccountIds) {
      copy.creditTerms = {
        ...copy.creditTerms,
        collateralAccountIds: [...account.creditTerms.collateralAccountIds],
      };
    }
  }
  return copy;
}

function sliceLane<T extends { date: string }>(
  lane: readonly T[],
  asOf: IsoDate,
  preview: number,
): T[] {
  const end = addCalendarDays(asOf, preview);
  return lane.filter((day) => day.date <= end);
}

function minChecking(lane: readonly { checkingClosingCents: number }[]): number | null {
  if (lane.length === 0) return null;
  return lane.reduce(
    (lowest, day) => Math.min(lowest, day.checkingClosingCents),
    lane[0]?.checkingClosingCents ?? 0,
  );
}

function covered(lane: readonly { checkingClosingCents: number }[]): boolean {
  return lane.length > 0 && lane.every((day) => day.checkingClosingCents >= 0);
}

function firstShortfall(
  lane: readonly { date: IsoDate; checkingClosingCents: number }[],
  floor: number,
): IsoDate | null {
  const day = lane.find((row) => row.checkingClosingCents < floor || row.checkingClosingCents < 0);
  return day?.date ?? null;
}

function raised(plan: FundingPlan): number {
  return plan.actions
    .filter((action) => action.kind !== "checking_cash")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function earliestUnverified(inflows: readonly Inflow[]): Inflow | undefined {
  return inflows
    .filter((inflow) => !inflow.verified)
    .sort(
      (left, right) =>
        left.expectedOn.localeCompare(right.expectedOn) || left.id.localeCompare(right.id),
    )[0];
}

function assumption(id: string, label: string, verification: Verification): ScenarioAssumption {
  return { id, label, verification };
}

function uniqueAssumptions(rows: readonly ScenarioAssumption[]): ScenarioAssumption[] {
  const seen = new Set<string>();
  const unique: ScenarioAssumption[] = [];
  for (const row of [...rows].sort((left, right) => left.id.localeCompare(right.id))) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    unique.push(row);
  }
  return unique;
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))].sort();
}

function parseDate(value: string): IsoDate {
  try {
    return isoDate(value);
  } catch {
    throw new FinanceError("invalid_scenario", `Date ${value} is not a scenario date.`);
  }
}

function assertInHorizon(date: IsoDate, asOf: IsoDate, horizonEnd: IsoDate, label: string): void {
  if (date < asOf || date > horizonEnd) {
    throw new FinanceError(
      "invalid_scenario",
      `${label} ${date} is outside ${asOf} through ${horizonEnd}.`,
    );
  }
}

function cleanLabel(value: string | undefined, fallback: string): string {
  const cleaned = (value ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

function scopedId(prefix: string, raw: string): string {
  const cleaned = `${prefix}-${raw}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 81);
  return /^[A-Za-z0-9]/.test(cleaned) ? cleaned : `m${cleaned}`.slice(0, 81);
}
