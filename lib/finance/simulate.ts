/**
 * @module
 * Day-by-day cash simulation for checking and savings.
 *
 * Two lanes share one event list. The protected lane skips inflows that are
 * not verified and have not posted. Payments are scheduled, not skipped: a
 * shortfall shows up as a floor breach on that day. Future card-payment
 * transactions are not applied when an unpaid statement obligation already
 * represents the same card, so the payment is not counted twice.
 */
import type { FundingAction, Inflow, IsoDate, Obligation, Transaction } from "@/lib/contracts";
import { cents, formatUsd } from "@/lib/contracts";
import {
  addCalendarDays,
  businessDaysBefore,
  calendarDaysBetween,
  eachDateInclusive,
  laterDate,
} from "@/lib/finance/dates";
import type { EngineSnapshot } from "@/lib/finance/types";
import { primaryChecking, savingsAccounts } from "@/lib/finance/snapshot";

/** One row of a simulation, before it is shaped into a `DailyForecast`. */
export interface SimDay {
  date: IsoDate;
  checkingClosingCents: number;
  savingsClosingCents: number;
  checkingTroughCents: number;
  savingsTroughCents: number;
  events: string[];
  policyBreaches: string[];
}

/** How an obligation is dated inside one simulation. */
export interface SimConfig {
  includeUnverifiedInflows: boolean;
  /** `buffer` walks back `paymentBufferDays`. `due` pays on the due date itself. */
  paymentTiming: "buffer" | "due";
  actions: readonly FundingAction[];
  /** Replaces the scheduled date for specific obligations. Used to pay a revolving card earlier. */
  paymentDateOverrides?: Readonly<Record<string, IsoDate>>;
  /** Extra checking outflow on the as-of date, for the safe-to-spend search. */
  immediateSpendCents?: number;
}

interface TimedEvent {
  id: string;
  date: IsoDate;
  priority: number;
  checkingDeltaCents: number;
  savingsDeltaCents: number;
  protected: boolean;
  label: string;
}

/**
 * Projects checking and savings from the as-of balances through the horizon.
 *
 * @param snapshot - Normalized snapshot. Transactions on or before the as-of date are ignored.
 * @param config - Lane, payment timing, and the plan actions to settle.
 * @returns One row per scenario day, including the as-of date.
 * Side effects: none.
 */
export function simulate(snapshot: EngineSnapshot, config: SimConfig): SimDay[] {
  const checking = primaryChecking(snapshot.accounts);
  const savings = savingsAccounts(snapshot.accounts);
  let checkingBalance = checking?.balanceCents ?? 0;
  let savingsBalance = savings.reduce((sum, account) => sum + (account.balanceCents ?? 0), 0);
  const events = collectEvents(snapshot, config);
  const dates = eachDateInclusive(snapshot.asOfDate, snapshot.horizonDays);
  const rows: SimDay[] = [];

  for (const date of dates) {
    const dayEvents = events
      .filter(
        (event) => event.date === date && (config.includeUnverifiedInflows || event.protected),
      )
      .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id));
    let checkingTrough = checkingBalance;
    let savingsTrough = savingsBalance;
    const labels: string[] = [];
    const breaches: string[] = [];

    for (const event of dayEvents) {
      checkingBalance += event.checkingDeltaCents;
      savingsBalance += event.savingsDeltaCents;
      checkingTrough = Math.min(checkingTrough, checkingBalance);
      savingsTrough = Math.min(savingsTrough, savingsBalance);
      labels.push(event.label);
      recordFloorBreaches(
        breaches,
        date,
        event.id,
        checkingBalance,
        savingsBalance,
        snapshot.policy.checkingFloorCents,
        snapshot.policy.savingsFloorCents,
      );
    }
    // A day with no event can still open under a floor. The trough is the
    // balance, and feasibility already uses it. The forecast must say so too.
    recordFloorBreaches(
      breaches,
      date,
      "closing",
      checkingTrough,
      savingsTrough,
      snapshot.policy.checkingFloorCents,
      snapshot.policy.savingsFloorCents,
    );

    rows.push({
      date,
      checkingClosingCents: checkingBalance,
      savingsClosingCents: savingsBalance,
      checkingTroughCents: checkingTrough,
      savingsTroughCents: savingsTrough,
      events: labels,
      policyBreaches: breaches,
    });
  }

  return rows;
}

/**
 * @param snapshot - Normalized snapshot.
 * @param config - Timing and actions.
 * @returns Every event either lane might apply. The lane filter happens per day.
 * Side effects: none.
 */
function collectEvents(snapshot: EngineSnapshot, config: SimConfig): TimedEvent[] {
  const events: TimedEvent[] = [];
  const checking = primaryChecking(snapshot.accounts);
  const selected = new Set(snapshot.obligationIds);
  const horizonEnd = addCalendarDays(snapshot.asOfDate, snapshot.horizonDays);

  if (config.immediateSpendCents && config.immediateSpendCents > 0) {
    events.push({
      id: "probe-spend",
      date: snapshot.asOfDate,
      priority: 5,
      checkingDeltaCents: -config.immediateSpendCents,
      savingsDeltaCents: 0,
      protected: true,
      label: `Immediate spend probe ${formatUsd(cents(config.immediateSpendCents))}`,
    });
  }

  for (const inflow of snapshot.inflows) {
    const date = inflow.receivedOn ?? inflow.expectedOn;
    if (date < snapshot.asOfDate || date > horizonEnd) {
      continue;
    }
    const verified = inflow.verified || inflow.receivedOn !== undefined;
    events.push({
      id: `inflow-${inflow.id}`,
      date,
      priority: 10,
      checkingDeltaCents: inflow.amountCents,
      savingsDeltaCents: 0,
      protected: verified,
      label: inflowLabel(inflow, verified),
    });
  }

  for (const transaction of snapshot.transactions) {
    if (transaction.bookedOn <= snapshot.asOfDate || transaction.bookedOn > horizonEnd) {
      continue;
    }
    if (isDuplicateCardPayment(transaction, snapshot)) {
      continue;
    }
    let checkingDelta = 0;
    let savingsDelta = 0;
    for (const leg of transaction.legs) {
      const account = snapshot.accounts.find((candidate) => candidate.id === leg.accountId);
      if (!account) {
        continue;
      }
      if (account.kind === "checking") {
        checkingDelta += leg.amountCents;
      } else if (account.kind === "savings") {
        savingsDelta += leg.amountCents;
      }
    }
    if (checkingDelta === 0 && savingsDelta === 0) {
      continue;
    }
    events.push({
      id: `txn-${transaction.id}`,
      date: transaction.bookedOn,
      priority: 25 + transaction.eventPriority,
      checkingDeltaCents: checkingDelta,
      savingsDeltaCents: savingsDelta,
      protected: true,
      label: transaction.description,
    });
  }

  for (const action of config.actions) {
    if (action.kind === "checking_cash" || action.kind.startsWith("hypothetical_")) {
      continue;
    }
    const settlement = action.expectedSettlementOn;
    if (settlement < snapshot.asOfDate || settlement > horizonEnd) {
      continue;
    }
    const savingsOut = action.kind === "savings_transfer" ? action.amountCents : 0;
    events.push({
      id: `action-${action.id}`,
      date: settlement,
      priority: 20,
      checkingDeltaCents: action.amountCents,
      savingsDeltaCents: -savingsOut,
      protected: true,
      label: `${actionLabel(action.kind)} settles ${formatUsd(cents(action.amountCents))}`,
    });
  }

  for (const obligation of snapshot.obligations) {
    if (!selected.has(obligation.id) || obligation.status === "paid") {
      continue;
    }
    const date = paymentDate(snapshot, obligation, config);
    if (date > horizonEnd) {
      continue;
    }
    const scheduled = date < snapshot.asOfDate ? snapshot.asOfDate : date;
    events.push({
      id: `pay-${obligation.id}`,
      date: scheduled,
      priority: 30,
      checkingDeltaCents: -obligation.amountCents,
      savingsDeltaCents: 0,
      protected: true,
      label: `${obligation.title} paid ${formatUsd(cents(obligation.amountCents))}`,
    });
  }

  if (checking === undefined) {
    return events;
  }
  return events;
}

/**
 * A future `card_payment` that hits the same card as an unpaid statement
 * obligation is the obligation seen twice. The obligation is the one that
 * leaves checking.
 *
 * @param transaction - Future ledger row.
 * @param snapshot - Snapshot whose obligations are the payment schedule.
 * @returns True when the transaction should be ignored.
 * Side effects: none.
 */
/**
 * Records a reserve or negative-balance breach once per day and kind.
 *
 * @param breaches - Day list. Not duplicated when an earlier event already recorded the kind.
 * @param date - Scenario date.
 * @param sourceId - Event id, or `closing` when the day opened under the floor.
 * @param checkingCents - Checking balance being tested, in cents.
 * @param savingsCents - Savings balance being tested, in cents.
 * @param checkingFloorCents - Policy floor, in cents.
 * @param savingsFloorCents - Policy floor, in cents.
 * Side effects: appends to `breaches`.
 */
function recordFloorBreaches(
  breaches: string[],
  date: IsoDate,
  sourceId: string,
  checkingCents: number,
  savingsCents: number,
  checkingFloorCents: number,
  savingsFloorCents: number,
): void {
  if (
    checkingCents < checkingFloorCents &&
    !breaches.some((row) => row.startsWith(`checking_floor:${date}:`))
  ) {
    breaches.push(`checking_floor:${date}:${sourceId}`);
  }
  if (checkingCents < 0 && !breaches.some((row) => row.startsWith(`negative_checking:${date}:`))) {
    breaches.push(`negative_checking:${date}:${sourceId}`);
  }
  if (
    savingsCents < savingsFloorCents &&
    !breaches.some((row) => row.startsWith(`savings_floor:${date}:`))
  ) {
    breaches.push(`savings_floor:${date}:${sourceId}`);
  }
  if (savingsCents < 0 && !breaches.some((row) => row.startsWith(`negative_savings:${date}:`))) {
    breaches.push(`negative_savings:${date}:${sourceId}`);
  }
}

function isDuplicateCardPayment(transaction: Transaction, snapshot: EngineSnapshot): boolean {
  if (transaction.kind !== "card_payment") {
    return false;
  }
  const cardIds = new Set(
    snapshot.obligations
      .filter(
        (obligation) =>
          obligation.type === "credit_card_statement" &&
          obligation.status !== "paid" &&
          obligation.accountId !== undefined,
      )
      .map((obligation) => obligation.accountId as string),
  );
  return transaction.legs.some((leg) => cardIds.has(leg.accountId));
}

/**
 * @param snapshot - Snapshot, for the as-of date, horizon, and buffer.
 * @param obligation - Bill to schedule.
 * @param config - Buffer versus due date, plus optional early-pay overrides.
 * @returns The scenario date the payment leaves checking.
 * Side effects: none.
 */
export function paymentDate(
  snapshot: EngineSnapshot,
  obligation: Obligation,
  config: Pick<SimConfig, "paymentTiming" | "paymentDateOverrides">,
): IsoDate {
  const override = config.paymentDateOverrides?.[obligation.id];
  if (override) {
    return override;
  }
  if (config.paymentTiming === "due" || snapshot.policy.paymentBufferDays === 0) {
    return obligation.dueDate;
  }
  const buffered = businessDaysBefore(obligation.dueDate, snapshot.policy.paymentBufferDays);
  if (buffered < snapshot.asOfDate && obligation.dueDate >= snapshot.asOfDate) {
    return obligation.dueDate;
  }
  return buffered;
}

/**
 * @param inflow - Expected or posted cash.
 * @param verified - True when the protected lane may count it.
 * @returns A short event label.
 * Side effects: none.
 */
function inflowLabel(inflow: Inflow, verified: boolean): string {
  const state = verified ? "verified" : "unverified";
  return `${inflow.title} ${state} ${formatUsd(cents(inflow.amountCents))}`;
}

/**
 * @param kind - Funding kind.
 * @returns A short noun for the event list.
 * Side effects: none.
 */
function actionLabel(kind: FundingAction["kind"]): string {
  switch (kind) {
    case "savings_transfer":
      return "Savings transfer";
    case "sell_security":
      return "Security sale";
    case "sell_crypto":
      return "Crypto sale";
    case "existing_credit_line":
      return "Credit line draw";
    case "existing_heloc":
      return "HELOC draw";
    case "checking_cash":
      return "Checking cash";
    default:
      return "Hypothetical financing";
  }
}

/**
 * The additional cash that must arrive strictly before each day so checking
 * never prints below `floorCents` on the unfunded path.
 * An inflow that arrives later does not erase an earlier gap.
 *
 * @param days - Unfunded simulation. Troughs are the balances with no new plan.
 * @param floorCents - Checking floor, or the opening balance when a strategy refuses to spend checking.
 * @returns Gaps in date order. `incrementalCents` is the new money that day requires.
 * Side effects: none.
 */
export function findCashGaps(
  days: readonly SimDay[],
  floorCents: number,
): { date: IsoDate; incrementalCents: number; cumulativeCents: number }[] {
  let peak = 0;
  const gaps: { date: IsoDate; incrementalCents: number; cumulativeCents: number }[] = [];
  for (const day of days) {
    const need = Math.max(0, floorCents - day.checkingTroughCents);
    if (need > peak) {
      gaps.push({ date: day.date, incrementalCents: need - peak, cumulativeCents: need });
      peak = need;
    }
  }
  return gaps;
}

/**
 * Latest payment date among selected obligations, for counting which inflows
 * actually fund a bill rather than arriving after the bills are paid.
 *
 * @param snapshot - Normalized snapshot.
 * @param config - Payment timing.
 * @returns The last scheduled payment date, or the as-of date when nothing is selected.
 * Side effects: none.
 */
export function lastPaymentDate(
  snapshot: EngineSnapshot,
  config: Pick<SimConfig, "paymentTiming" | "paymentDateOverrides">,
): IsoDate {
  let last = snapshot.asOfDate;
  for (const obligation of snapshot.obligations) {
    if (!snapshot.obligationIds.includes(obligation.id) || obligation.status === "paid") {
      continue;
    }
    last = laterDate(last, paymentDate(snapshot, obligation, config));
  }
  return last;
}

/**
 * Inflows the lane treats as collected on or before the last payment.
 *
 * @param snapshot - Normalized snapshot.
 * @param includeUnverified - Conditional lane includes unverified inflows.
 * @param lastPayment - Cutoff date, inclusive.
 * @returns Cents of inflows that reduced the funding gap.
 * Side effects: none.
 */
export function inflowsBefore(
  snapshot: EngineSnapshot,
  includeUnverified: boolean,
  lastPayment: IsoDate,
): number {
  return snapshot.inflows.reduce((sum, inflow) => {
    const date = inflow.receivedOn ?? inflow.expectedOn;
    const verified = inflow.verified || inflow.receivedOn !== undefined;
    if (date < snapshot.asOfDate || date > lastPayment) {
      return sum;
    }
    if (!includeUnverified && !verified) {
      return sum;
    }
    return sum + inflow.amountCents;
  }, 0);
}

/**
 * Calendar days from the as-of date to a payment. Used for revolving-card interest.
 *
 * @param asOf - Scenario as-of date.
 * @param payment - Date the statement leaves checking.
 * @returns Non-negative day count.
 * Side effects: none.
 */
export function daysCarried(asOf: IsoDate, payment: IsoDate): number {
  return Math.max(0, calendarDaysBetween(asOf, payment));
}
