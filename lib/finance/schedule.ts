/**
 * @module
 * Turns one strategy spec into dated funding actions.
 *
 * Gaps come from the unfunded checking path. Each gap is the new cash that
 * must settle on the previous business day so the checking floor holds on the
 * payment morning. Savings, then sales, then an existing line fill that gap.
 * Amounts stay in cents. A source that cannot settle in time is not used.
 */
import type { FinancialAccount, FundingAction, IsoDate } from "@/lib/contracts";
import { annualRate, cents } from "@/lib/contracts";
import { ASSUMPTION_IDS, DEFAULT_COST_ASSUMPTIONS } from "@/lib/finance/assumptions";
import { quoteExistingDraw, type CollateralPosition } from "@/lib/finance/borrow";
import type { GainLeg, InterestLeg, YieldLeg } from "@/lib/finance/costs";
import { formatQuantity, parseQuantity, proceedsForQuantity } from "@/lib/finance/decimal";
import {
  addBusinessDays,
  addCalendarDays,
  businessDaysBefore,
  calendarDaysBetween,
  earlierDate,
  nextBusinessDayOnOrAfter,
  previousBusinessDay,
} from "@/lib/finance/dates";
import { simpleInterestCents } from "@/lib/finance/money";
import { listDrawableLines, listSellableLots, type SellableLot } from "@/lib/finance/positions";
import { isRetirementAccount, primaryChecking, savingsAccounts } from "@/lib/finance/snapshot";
import {
  daysCarried,
  findCashGaps,
  inflowsBefore,
  lastPaymentDate,
  paymentDate,
  simulate,
  type SimConfig,
} from "@/lib/finance/simulate";
import { planSpecificLotSale, quantityForProceeds } from "@/lib/finance/taxLots";
import type { EngineSnapshot } from "@/lib/finance/types";

/** Which sources a candidate is allowed to touch, and in what order. */
export interface StrategySpec {
  /** Stable suffix for the plan id. Letters, digits, and hyphens only. */
  id: string;
  /** Comparison family the UI groups on. */
  family:
    | "checking_then_savings"
    | "savings_then_checking"
    | "cash_and_tax_lot_sale"
    | "existing_line"
    | "hybrid"
    | "early_card_pay";
  paymentTiming: "buffer" | "due";
  /** Size the gaps as if checking could not be spent below its opening balance. */
  preserveCheckingSurplus: boolean;
  /** Size the gaps on the conditional lane. False ignores unverified inflows. */
  relyOnUnverifiedInflows: boolean;
  useSavings: boolean;
  saleMode: "none" | "securities" | "securities_and_crypto" | "highest_tax_security";
  /** Share of the post-savings remainder a hybrid may raise by selling. `1` sells whatever is needed. */
  saleFraction: number;
  useLine: boolean;
  /** Pay revolving card statements on the next business day when grace is not active. */
  accelerateRevolving: boolean;
}

/** One fully dated candidate before ranking. */
export interface BuiltCandidate {
  spec: StrategySpec;
  actions: FundingAction[];
  yields: YieldLeg[];
  interest: InterestLeg[];
  gains: GainLeg[];
  cardInterestCents: number;
  assumptionIds: string[];
  riskFlags: string[];
  /** Sentences that name the binding gap or a source that could not settle. */
  notes: string[];
  unfilledCents: number;
  /** Obligation payment dates that differ from the buffer, keyed by obligation id. */
  paymentDateOverrides: Readonly<Record<string, IsoDate>>;
}

interface OpenGap {
  date: IsoDate;
  incrementalCents: number;
  remainingCents: number;
}

interface MutableLot extends SellableLot {
  remainingTicks: bigint;
  remainingBasisCents: number;
}

/**
 * Builds the actions for one spec.
 *
 * @param snapshot - Normalized snapshot.
 * @param spec - Source order and payment timing.
 * @param immediateSpendCents - Optional as-of outflow used by the safe-to-spend search.
 * @returns Actions, pricing legs, and any cents that still could not be funded in time.
 * Side effects: none.
 */
export function buildCandidate(
  snapshot: EngineSnapshot,
  spec: StrategySpec,
  immediateSpendCents = 0,
): BuiltCandidate {
  const checking = primaryChecking(snapshot.accounts);
  const paymentDateOverrides = spec.accelerateRevolving ? earlyCardDates(snapshot, spec) : {};
  const simConfig: SimConfig = {
    includeUnverifiedInflows: spec.relyOnUnverifiedInflows,
    paymentTiming: spec.paymentTiming,
    actions: [],
    paymentDateOverrides,
    immediateSpendCents,
  };
  const unfunded = simulate(snapshot, simConfig);
  const floor = gapFloor(snapshot, spec);
  const notes: string[] = [];
  const gaps = repairStrandedGaps(
    snapshot,
    findCashGaps(unfunded, floor).map((gap) => ({
      date: gap.date,
      incrementalCents: gap.incrementalCents,
      remainingCents: gap.incrementalCents,
    })),
    notes,
  );
  const actions: FundingAction[] = [];
  const yields: YieldLeg[] = [];
  const interest: InterestLeg[] = [];
  const gains: GainLeg[] = [];
  const riskFlags: string[] = [];
  const soldUnstressed = new Map<string, number>();

  if (gaps.length > 0) {
    const first = gaps[0];
    if (first) {
      notes.push(
        `Binding constraint: ${first.incrementalCents} cents must settle before ${first.date} or checking finishes that day under the ${floor} cent floor.`,
      );
    }
  }

  if (spec.useSavings && checking) {
    fillSavings(snapshot, checking, gaps, actions, yields, notes);
  }
  if (spec.saleMode !== "none" && checking) {
    fillSales(snapshot, spec, checking, gaps, actions, gains, riskFlags, soldUnstressed, notes);
  }
  if (spec.useLine && checking) {
    fillLines(snapshot, checking, gaps, actions, interest, riskFlags, soldUnstressed, notes);
  }

  const merged = mergeActions(actions);
  actions.length = 0;
  actions.push(...merged);
  const unfilled = gaps.reduce((sum, gap) => sum + gap.remainingCents, 0);
  const external = actions.reduce((sum, action) => sum + action.amountCents, 0);
  const checkingCash = checkingContribution(snapshot, spec, simConfig, external);
  if (checking && checkingCash > 0) {
    actions.unshift(checkingAction(snapshot, checking, checkingCash, spec));
  }

  const cardInterest = revolvingInterest(snapshot, spec, simConfig);
  if (snapshot.stressMarketDrop > 0) {
    riskFlags.push("market_drop_stress");
  }

  return {
    spec,
    actions,
    yields,
    interest,
    gains,
    cardInterestCents: cardInterest,
    assumptionIds: assumptionIds(snapshot, spec, actions, simConfig.paymentDateOverrides ?? {}),
    riskFlags: unique(riskFlags),
    notes,
    unfilledCents: unfilled,
    paymentDateOverrides: simConfig.paymentDateOverrides ?? {},
  };
}

/**
 * The standard specs, in a fixed order, skipping ones the policy cannot run.
 * The list stays under the 25-candidate cap.
 *
 * @param snapshot - Normalized snapshot.
 * @returns Specs to price. Alex with sales and borrowing disabled gets the cash specs only.
 * Side effects: none.
 */
export function strategySpecs(snapshot: EngineSnapshot): StrategySpec[] {
  const specs: StrategySpec[] = [
    cashSpec("checking-then-savings", "checking_then_savings", false, true),
    cashSpec("checking-then-savings-protected", "checking_then_savings", false, false),
    cashSpec("savings-then-checking", "savings_then_checking", true, true),
  ];
  if (snapshot.policy.allowSales && listSellableLots(snapshot, false).length > 0) {
    specs.push(saleSpec("cash-and-tax-lot-sale", "cash_and_tax_lot_sale", "securities", 1, false));
    specs.push(
      saleSpec("sale-highest-tax-lot", "cash_and_tax_lot_sale", "highest_tax_security", 1, false),
    );
  }
  if (
    snapshot.policy.allowSales &&
    listSellableLots(snapshot, true).some((lot) => lot.kind === "sell_crypto")
  ) {
    specs.push(
      saleSpec("cash-crypto-and-lots", "cash_and_tax_lot_sale", "securities_and_crypto", 1, false),
    );
  }
  if (snapshot.policy.allowBorrowing && listDrawableLines(snapshot).length > 0) {
    specs.push({
      ...cashSpec("existing-line", "existing_line", false, true),
      useSavings: false,
      useLine: true,
    });
    specs.push({
      ...cashSpec("existing-line-and-cash", "existing_line", false, true),
      useLine: true,
    });
    if (snapshot.policy.allowSales && listSellableLots(snapshot, false).length > 0) {
      specs.push(saleSpec("hybrid-cash-sale-line", "hybrid", "securities", 0.5, true));
    } else {
      specs.push({
        ...cashSpec("hybrid-cash-line", "hybrid", false, true),
        useLine: true,
      });
    }
  }
  if (hasRevolvingCard(snapshot)) {
    specs.push({
      ...cashSpec("early-card-pay", "early_card_pay", false, true),
      accelerateRevolving: true,
    });
  }
  return specs.slice(0, 25);
}

/**
 * @param snapshot - Normalized snapshot.
 * @param spec - Strategy. Preserving checking surplus raises the gap floor to the opening balance.
 * @returns The floor used to measure gaps. Not the breach floor, which stays the policy floor.
 * Side effects: none.
 */
/**
 * Moves cents that are short before any transfer can settle onto the first
 * date cash can arrive.
 *
 * A bill on the as-of weekend cannot be funded by savings that settle the
 * following Tuesday. Leaving that gap on the weekend date drops the cents,
 * so checking stays under the floor after money could have moved. The early
 * days stay short — feasibility still fails — and the repair is scheduled
 * on the first settleable date.
 *
 * @param snapshot - Normalized snapshot. Dates are `YYYY-MM-DD`.
 * @param gaps - Unfunded gaps. Incremental cents are not mutated in place.
 * @param notes - Settlement sentences appended for each stranded day.
 * @returns Gaps in date order. Stranded cents are added to the repair date.
 * Side effects: none beyond `notes`.
 */
function repairStrandedGaps(
  snapshot: EngineSnapshot,
  gaps: readonly OpenGap[],
  notes: string[],
): OpenGap[] {
  const earliest = addBusinessDays(
    nextBusinessDayOnOrAfter(snapshot.asOfDate),
    DEFAULT_COST_ASSUMPTIONS.transferLagBusinessDays,
  );
  let stranded = 0;
  const kept: OpenGap[] = [];
  for (const gap of gaps) {
    if (previousBusinessDay(gap.date) < earliest) {
      stranded += gap.remainingCents;
      notes.push(
        `${gap.remainingCents} cents are short on ${gap.date}, before savings can settle on ${earliest}. That day stays under the reserve. The amount is scheduled onto the first date cash can arrive.`,
      );
      continue;
    }
    kept.push({ ...gap });
  }
  if (stranded <= 0) return kept;
  const repairOn = firstSettleableGapDate(snapshot, earliest);
  if (!repairOn) {
    notes.push(
      `${stranded} cents stay uncovered. No date in the horizon can receive a settlement on or after ${earliest}.`,
    );
    return kept;
  }
  const existing = kept.find((gap) => gap.date === repairOn);
  if (existing) {
    existing.incrementalCents += stranded;
    existing.remainingCents += stranded;
    return kept;
  }
  kept.push({ date: repairOn, incrementalCents: stranded, remainingCents: stranded });
  kept.sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
  return kept;
}

/**
 * @param snapshot - Normalized snapshot.
 * @param earliestSettlement - First date a savings transfer can credit checking.
 * @returns The first gap date whose previous business day is on or after that settlement, or null.
 * Side effects: none.
 */
function firstSettleableGapDate(
  snapshot: EngineSnapshot,
  earliestSettlement: IsoDate,
): IsoDate | null {
  const end = addCalendarDays(snapshot.asOfDate, snapshot.horizonDays);
  for (let offset = 0; offset <= snapshot.horizonDays; offset += 1) {
    const date = addCalendarDays(snapshot.asOfDate, offset);
    if (date > end) break;
    if (previousBusinessDay(date) >= earliestSettlement) return date;
  }
  return null;
}

function gapFloor(snapshot: EngineSnapshot, spec: StrategySpec): number {
  if (!spec.preserveCheckingSurplus) {
    return snapshot.policy.checkingFloorCents;
  }
  return primaryChecking(snapshot.accounts)?.balanceCents ?? snapshot.policy.checkingFloorCents;
}

/**
 * @param id - Spec id.
 * @param family - Comparison family.
 * @param preserveCheckingSurplus - True for savings-then-checking.
 * @param relyOnUnverifiedInflows - False for the protected cash plan.
 * @returns A cash-only spec.
 * Side effects: none.
 */
function cashSpec(
  id: string,
  family: StrategySpec["family"],
  preserveCheckingSurplus: boolean,
  relyOnUnverifiedInflows: boolean,
): StrategySpec {
  return {
    id,
    family,
    paymentTiming: "buffer",
    preserveCheckingSurplus,
    relyOnUnverifiedInflows,
    useSavings: true,
    saleMode: "none",
    saleFraction: 1,
    useLine: false,
    accelerateRevolving: false,
  };
}

/**
 * @param id - Spec id.
 * @param family - Comparison family.
 * @param saleMode - Which lots may be sold.
 * @param saleFraction - Cap on sale proceeds as a share of the post-savings gap.
 * @param useLine - True when the rest may be drawn.
 * @returns A spec that spends checking and savings, then sells.
 * Side effects: none.
 */
function saleSpec(
  id: string,
  family: StrategySpec["family"],
  saleMode: StrategySpec["saleMode"],
  saleFraction: number,
  useLine: boolean,
): StrategySpec {
  return {
    ...cashSpec(id, family, false, true),
    saleMode,
    saleFraction,
    useLine,
  };
}

/**
 * @param snapshot - Normalized snapshot.
 * @returns True when a selected card statement is revolving (`gracePeriodAssumed === false`) and has an APR.
 * Side effects: none.
 */
function hasRevolvingCard(snapshot: EngineSnapshot): boolean {
  return snapshot.obligations.some((obligation) => {
    if (
      obligation.type !== "credit_card_statement" ||
      !snapshot.obligationIds.includes(obligation.id)
    ) {
      return false;
    }
    const account = snapshot.accounts.find((candidate) => candidate.id === obligation.accountId);
    return account?.gracePeriodAssumed === false && account.apr !== undefined;
  });
}

/**
 * Pays a revolving statement on the next business day, and never later than the buffered due date.
 *
 * @param snapshot - Normalized snapshot.
 * @param spec - Spec whose timing is the fallback.
 * @returns Overrides keyed by obligation id.
 * Side effects: none.
 */
function earlyCardDates(snapshot: EngineSnapshot, spec: StrategySpec): Record<string, IsoDate> {
  const overrides: Record<string, IsoDate> = {};
  const early = nextBusinessDayOnOrAfter(snapshot.asOfDate);
  for (const obligation of snapshot.obligations) {
    if (!hasRevolvingCard({ ...snapshot, obligationIds: [obligation.id] })) {
      continue;
    }
    const normal = paymentDate(snapshot, obligation, { paymentTiming: spec.paymentTiming });
    overrides[obligation.id] = earlierDate(early, normal);
  }
  return overrides;
}

/**
 * @param snapshot - Normalized snapshot.
 * @param checking - Destination account.
 * @param gaps - Mutated as they are filled.
 * @param actions - Destination list.
 * @param yields - Forgone-yield legs.
 * @param notes - Settlement failures.
 * Side effects: none beyond the arrays passed in.
 */
function fillSavings(
  snapshot: EngineSnapshot,
  checking: FinancialAccount,
  gaps: OpenGap[],
  actions: FundingAction[],
  yields: YieldLeg[],
  notes: string[],
): void {
  const drawable = new Map<string, number>();
  for (const account of savingsAccounts(snapshot.accounts)) {
    if (!canSpendCash(snapshot, account)) {
      continue;
    }
    const balance = account.balanceCents ?? 0;
    drawable.set(account.id, Math.max(0, balance - snapshot.policy.savingsFloorCents));
  }
  const lag = DEFAULT_COST_ASSUMPTIONS.transferLagBusinessDays;
  const earliest = addBusinessDays(nextBusinessDayOnOrAfter(snapshot.asOfDate), lag);

  for (const gap of gaps) {
    if (gap.remainingCents <= 0) {
      continue;
    }
    const settleBy = previousBusinessDay(gap.date);
    if (settleBy < earliest) {
      notes.push(
        `Savings cannot settle before ${gap.date}. The earliest settlement is ${earliest}, which is after the payment needs the cash.`,
      );
      continue;
    }
    for (const account of savingsAccounts(snapshot.accounts)) {
      if (gap.remainingCents <= 0) {
        break;
      }
      const room = drawable.get(account.id) ?? 0;
      if (room <= 0) {
        continue;
      }
      const amount = Math.min(room, gap.remainingCents);
      const action = movement({
        kind: "savings_transfer",
        source: account,
        checking,
        amount,
        settlement: settleBy,
        lag,
        approvalRequired: snapshot.policy.requireApprovalForEveryTransfer,
      });
      actions.push(action);
      const days = Math.max(1, calendarDaysBetween(settleBy, gap.date));
      if (account.apy !== undefined) {
        yields.push({ actionId: action.id, principalCents: amount, apy: account.apy, days });
      } else {
        notes.push(`Savings ${account.id} has no APY, so forgone yield was not priced.`);
      }
      drawable.set(account.id, room - amount);
      gap.remainingCents -= amount;
    }
  }
}

/**
 * @param snapshot - Normalized snapshot.
 * @param spec - Which lots and what fraction.
 * @param checking - Where sale proceeds land.
 * @param gaps - Mutated as they are filled.
 * @param actions - Destination list.
 * @param gains - Gain legs before tax.
 * @param riskFlags - Concentration and crypto flags.
 * @param soldUnstressed - Unstressed market value removed, by account, for the collateral check.
 * @param notes - Lots that could not settle.
 * Side effects: none beyond the arrays and the map passed in.
 */
function fillSales(
  snapshot: EngineSnapshot,
  spec: StrategySpec,
  checking: FinancialAccount,
  gaps: OpenGap[],
  actions: FundingAction[],
  gains: GainLeg[],
  riskFlags: string[],
  soldUnstressed: Map<string, number>,
  notes: string[],
): void {
  const includeCrypto = spec.saleMode === "securities_and_crypto";
  let lots = listSellableLots(snapshot, includeCrypto).map(toMutable);
  if (spec.saleMode === "highest_tax_security") {
    const securities = lots.filter((lot) => lot.kind === "sell_security");
    const worst = securities[securities.length - 1];
    lots = worst ? [worst] : [];
  }
  const lag = DEFAULT_COST_ASSUMPTIONS.equitySettlementBusinessDays;
  const earliest = addBusinessDays(nextBusinessDayOnOrAfter(snapshot.asOfDate), lag);
  const postSavings = gaps.reduce((sum, gap) => sum + gap.remainingCents, 0);
  let budget =
    spec.saleFraction >= 1 ? Number.MAX_SAFE_INTEGER : Math.round(postSavings * spec.saleFraction);

  for (const gap of gaps) {
    if (gap.remainingCents <= 0 || budget <= 0) {
      continue;
    }
    const settleBy = previousBusinessDay(gap.date);
    if (settleBy < earliest) {
      notes.push(`A sale cannot settle before ${gap.date}. Equity settlement is T+${lag}.`);
      continue;
    }
    for (const lot of lots) {
      if (gap.remainingCents <= 0 || budget <= 0 || lot.remainingTicks <= 0n) {
        continue;
      }
      const want = Math.min(gap.remainingCents, budget);
      const quantity = quantityForProceeds(
        lot.unitPriceCents,
        want,
        formatQuantity(lot.remainingTicks),
      );
      if (quantity === "0") {
        continue;
      }
      const sale = planSpecificLotSale(
        {
          id: lot.lotId,
          acquiredOn: lot.acquiredOn,
          quantity: formatQuantity(lot.remainingTicks),
          remainingCostBasisCents: cents(lot.remainingBasisCents),
          eligibleForSpecificIdentification: true,
        },
        quantity,
        cents(lot.unitPriceCents),
      );
      if (sale.proceedsCents <= 0) {
        continue;
      }
      const ticks = parseQuantity(sale.quantitySold);
      lot.remainingTicks -= ticks;
      lot.remainingBasisCents -= sale.basisAllocatedCents;
      const action = movement({
        kind: lot.kind,
        sourceId: lot.lotId,
        checking,
        amount: sale.proceedsCents,
        settlement: settleBy,
        lag,
        approvalRequired: snapshot.policy.requireApprovalForEveryTransfer,
        scenarioOnly: true,
        executionEnabled: false,
      });
      actions.push(action);
      const tradeDate = action.effectiveOn;
      gains.push({
        actionId: action.id,
        gainCents: sale.estimatedGainCents,
        longTerm:
          calendarDaysBetween(lot.acquiredOn, tradeDate) >
          DEFAULT_COST_ASSUMPTIONS.longTermHoldingDays,
      });
      const removed = proceedsForQuantity(ticks, lot.unstressedUnitPriceCents);
      soldUnstressed.set(lot.accountId, (soldUnstressed.get(lot.accountId) ?? 0) + removed);
      if (sale.proceedsCents * 2 > lot.marketValueCents) {
        riskFlags.push("concentrated_sale");
      }
      if (lot.kind === "sell_crypto") {
        riskFlags.push("crypto_volatility");
      }
      if (lot.avoidSelling && !riskFlags.includes("asset_policy_avoided")) {
        riskFlags.push("asset_policy_avoided");
        notes.push(
          `Preference not satisfied: ${lot.symbol} is marked avoid selling. It is still proposed because no harder rule blocked it.`,
        );
      }
      gap.remainingCents -= sale.proceedsCents;
      budget -= sale.proceedsCents;
    }
  }
}

/**
 * @param snapshot - Normalized snapshot.
 * @param checking - Where the draw lands.
 * @param gaps - Mutated as they are filled.
 * @param actions - Destination list.
 * @param interest - Interest legs.
 * @param riskFlags - Variable-rate and collateral flags.
 * @param soldUnstressed - Sales already chosen in this candidate.
 * @param notes - Draws the stress covenant rejected.
 * Side effects: none beyond the arrays passed in.
 */
function fillLines(
  snapshot: EngineSnapshot,
  checking: FinancialAccount,
  gaps: OpenGap[],
  actions: FundingAction[],
  interest: InterestLeg[],
  riskFlags: string[],
  soldUnstressed: Map<string, number>,
  notes: string[],
): void {
  const lines = listDrawableLines(snapshot).map((line) => ({
    ...line,
    remaining: line.availableCents,
  }));
  const poolUsed = new Map<string, number>();
  const lag = DEFAULT_COST_ASSUMPTIONS.creditDrawLagBusinessDays;
  const earliest = addBusinessDays(nextBusinessDayOnOrAfter(snapshot.asOfDate), lag);
  const days =
    Math.max(0, snapshot.repaymentMonths) * DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth;
  const covenantDrop = Math.max(
    DEFAULT_COST_ASSUMPTIONS.comparisonMarketDrop,
    snapshot.stressMarketDrop,
  );

  for (const gap of gaps) {
    if (gap.remainingCents <= 0) {
      continue;
    }
    const settleBy = previousBusinessDay(gap.date);
    if (settleBy < earliest) {
      notes.push(`A credit draw cannot settle before ${gap.date}.`);
      continue;
    }
    for (const line of lines) {
      if (gap.remainingCents <= 0 || line.remaining <= 0) {
        continue;
      }
      const poolKey = line.collateralAccountIds.slice().sort().join("+") || line.id;
      const used = poolUsed.get(poolKey) ?? 0;
      const account = snapshot.accounts.find((candidate) => candidate.id === line.id);
      if (!account || account.apr === undefined) {
        continue;
      }
      const probe = quoteExistingDraw(
        account,
        cents(0),
        annualRate(account.apr),
        days,
        covenantDrop,
        collateralPositions(snapshot, line.collateralAccountIds, soldUnstressed),
        false,
      );
      const capacity = probe.stressedCapacityCents ?? line.remaining;
      const room = Math.min(line.remaining, Math.max(0, capacity - used));
      const amount = Math.min(room, gap.remainingCents);
      if (amount <= 0) {
        notes.push(
          `Line ${line.id} cannot fund ${gap.date}. Stressed capacity is ${capacity} cents after sales and a ${covenantDrop} market drop.`,
        );
        continue;
      }
      const draw = quoteExistingDraw(
        account,
        cents(amount),
        annualRate(account.apr),
        days,
        covenantDrop,
        collateralPositions(snapshot, line.collateralAccountIds, soldUnstressed),
        false,
      );
      if (!draw.stressedCollateralOk) {
        notes.push(
          `Line ${line.id} fails the ${covenantDrop} collateral stress at ${amount} cents.`,
        );
        continue;
      }
      const action = movement({
        kind: line.kind,
        source: account,
        checking,
        amount,
        settlement: settleBy,
        lag,
        approvalRequired: snapshot.policy.requireApprovalForEveryTransfer,
        facilityId: line.id,
      });
      actions.push(action);
      interest.push({
        actionId: action.id,
        principalCents: amount,
        annualRate: annualRate(account.apr),
        days,
      });
      if (line.variable) {
        riskFlags.push("variable_rate");
      }
      riskFlags.push("collateral_call_risk");
      if (days <= 0) {
        riskFlags.push("no_repayment_source");
      }
      line.remaining -= amount;
      poolUsed.set(poolKey, used + amount);
      gap.remainingCents -= amount;
    }
  }
}

/**
 * @param snapshot - Normalized snapshot.
 * @param accountIds - Accounts pledged to one line.
 * @param soldUnstressed - Unstressed market value this candidate already sells.
 * @returns Collateral rows. Crypto accounts are marked ineligible.
 * Side effects: none.
 */
function collateralPositions(
  snapshot: EngineSnapshot,
  accountIds: readonly string[],
  soldUnstressed: Map<string, number>,
): CollateralPosition[] {
  return accountIds.map((accountId) => {
    const account = snapshot.accounts.find((candidate) => candidate.id === accountId);
    const holdings = snapshot.holdings.filter((holding) => holding.accountId === accountId);
    const market = holdings.reduce((sum, holding) => sum + holding.estimatedMarketValueCents, 0);
    return {
      accountId,
      marketValueCents: market || account?.marketValueCents || 0,
      soldProceedsCents: soldUnstressed.get(accountId) ?? 0,
      ineligible: account?.kind === "crypto",
    };
  });
}

/**
 * Checking dollars the plan consumes. This is not a transfer.
 * It is the part of the obligation that opening checking pays after inflows and other actions.
 *
 * @param snapshot - Normalized snapshot.
 * @param spec - Lane and timing, so the right inflows are counted.
 * @param config - Payment timing and overrides.
 * @param externalCents - Cents raised by savings, sales, and draws.
 * @returns Cents of checking surplus the plan relies on. Never more than the surplus above the floor.
 * Side effects: none.
 */
function checkingContribution(
  snapshot: EngineSnapshot,
  spec: StrategySpec,
  config: SimConfig,
  externalCents: number,
): number {
  const checking = primaryChecking(snapshot.accounts);
  if (!checking || checking.balanceCents === undefined || !checking.fundingEligible) {
    return 0;
  }
  const surplus = Math.max(0, checking.balanceCents - snapshot.policy.checkingFloorCents);
  const obligations = snapshot.obligations
    .filter(
      (obligation) =>
        snapshot.obligationIds.includes(obligation.id) && obligation.status !== "paid",
    )
    .reduce((sum, obligation) => sum + obligation.amountCents, 0);
  const inflows = inflowsBefore(
    snapshot,
    spec.relyOnUnverifiedInflows,
    lastPaymentDate(snapshot, config),
  );
  const used = Math.max(0, obligations - inflows - externalCents);
  return Math.min(surplus, used);
}

/**
 * @param snapshot - Normalized snapshot.
 * @param checking - Source of the cash already sitting in checking.
 * @param amount - Cents of surplus the plan uses.
 * @param spec - Supplies the approval flag via the policy on the snapshot.
 * @returns A checking action dated on the as-of date. It does not move balances in the simulator.
 * Side effects: none.
 */
function checkingAction(
  snapshot: EngineSnapshot,
  checking: FinancialAccount,
  amount: number,
  spec: StrategySpec,
): FundingAction {
  const date = spec.accelerateRevolving
    ? nextBusinessDayOnOrAfter(snapshot.asOfDate)
    : snapshot.asOfDate;
  return {
    id: `cash-${checking.id}-${date}`,
    kind: "checking_cash",
    sourceId: checking.id,
    amountCents: cents(amount),
    effectiveOn: date,
    expectedSettlementOn: date,
    approvalRequired: snapshot.policy.requireApprovalForEveryTransfer,
    scenarioOnly: false,
  };
}

/**
 * Simple interest on revolving statement balances from the as-of date until payment.
 * An active grace period contributes nothing. A missing APR contributes nothing and is not invented.
 *
 * @param snapshot - Normalized snapshot.
 * @param spec - Timing.
 * @param config - Overrides for an early payment.
 * @returns Cents of modeled card interest.
 * Side effects: none.
 */
function revolvingInterest(
  snapshot: EngineSnapshot,
  spec: StrategySpec,
  config: SimConfig,
): number {
  let total = 0;
  for (const obligation of snapshot.obligations) {
    if (
      obligation.type !== "credit_card_statement" ||
      !snapshot.obligationIds.includes(obligation.id)
    ) {
      continue;
    }
    const account = snapshot.accounts.find((candidate) => candidate.id === obligation.accountId);
    if (!account || account.gracePeriodAssumed !== false || account.apr === undefined) {
      continue;
    }
    const when = paymentDate(snapshot, obligation, {
      paymentTiming: spec.paymentTiming,
      paymentDateOverrides: config.paymentDateOverrides,
    });
    total += simpleInterestCents(
      cents(obligation.amountCents),
      annualRate(account.apr),
      daysCarried(snapshot.asOfDate, when),
    );
  }
  return total;
}

/**
 * @param snapshot - Normalized snapshot.
 * @param spec - Which assumptions the actions actually used.
 * @param actions - Built actions.
 * @returns Stable assumption ids.
 * Side effects: none.
 */
function assumptionIds(
  snapshot: EngineSnapshot,
  spec: StrategySpec,
  actions: readonly FundingAction[],
  paymentDateOverrides: Readonly<Record<string, IsoDate>>,
): string[] {
  const ids: string[] = [
    ASSUMPTION_IDS.dayCount365,
    ASSUMPTION_IDS.halfUpRounding,
    ASSUMPTION_IDS.transferLag,
    spec.paymentTiming === "due" ? ASSUMPTION_IDS.paymentOnDueDate : ASSUMPTION_IDS.paymentBuffer,
  ];
  if (actions.some((action) => action.kind === "sell_security" || action.kind === "sell_crypto")) {
    ids.push(
      ASSUMPTION_IDS.ltcg15,
      ASSUMPTION_IDS.stcg22,
      ASSUMPTION_IDS.equitySettlement,
      ASSUMPTION_IDS.noTaxRefund,
    );
  }
  if (actions.some((action) => action.kind === "savings_transfer")) {
    ids.push(ASSUMPTION_IDS.savingsYieldPretax);
  }
  if (
    actions.some(
      (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
    )
  ) {
    ids.push(
      ASSUMPTION_IDS.repayment30DayMonths,
      ASSUMPTION_IDS.creditDrawLag,
      ASSUMPTION_IDS.marketDrop25,
    );
  }
  if (snapshot.accounts.some((account) => account.kind === "crypto")) {
    ids.push(ASSUMPTION_IDS.cryptoNotCollateral);
  }
  if (snapshot.properties.length > 0) {
    ids.push(ASSUMPTION_IDS.propertyNotCash);
  }
  if (snapshot.accounts.some((account) => account.gracePeriodAssumed === true)) {
    ids.push(ASSUMPTION_IDS.graceNoEarlyInterest);
  }
  for (const [obligationId, date] of Object.entries(paymentDateOverrides)) {
    ids.push(`early-pay-${obligationId}-${date}`);
  }
  return ids;
}

/**
 * @param snapshot - Normalized snapshot.
 * @param account - Cash account being drawn.
 * @returns False when the account is ineligible, unpriced, or a protected retirement account.
 * Side effects: none.
 */
function canSpendCash(snapshot: EngineSnapshot, account: FinancialAccount): boolean {
  if (!account.fundingEligible || account.balanceCents === undefined) {
    return false;
  }
  if (
    account.observation.verification === "unavailable" ||
    account.observation.verification === "stale"
  ) {
    return false;
  }
  if (snapshot.policy.protectRetirementAccounts && isRetirementAccount(account)) {
    return false;
  }
  return true;
}

interface MovementInput {
  kind: FundingAction["kind"];
  source?: FinancialAccount;
  sourceId?: string;
  checking: FinancialAccount;
  amount: number;
  settlement: IsoDate;
  lag: number;
  approvalRequired: boolean;
  scenarioOnly?: boolean;
  executionEnabled?: boolean;
  facilityId?: string;
}

/**
 * @param input - Kind, amount, and settlement.
 * @returns One positive funding action. Initiation is `lag` business days before settlement.
 * Side effects: none.
 */
function movement(input: MovementInput): FundingAction {
  const sourceId = input.sourceId ?? input.source?.id ?? input.checking.id;
  const scenarioOnly =
    input.scenarioOnly ?? !(input.executionEnabled ?? input.source?.executionEnabled ?? false);
  const action: FundingAction = {
    id: actionId(input.kind, sourceId, input.settlement),
    kind: input.kind,
    sourceId,
    destinationId: input.checking.id,
    amountCents: cents(input.amount),
    effectiveOn: businessDaysBefore(input.settlement, input.lag),
    expectedSettlementOn: input.settlement,
    approvalRequired: input.approvalRequired,
    scenarioOnly,
  };
  if (input.facilityId) {
    action.facilityId = input.facilityId;
  }
  return action;
}

/**
 * @param kind - Funding kind.
 * @param sourceId - Account or lot id.
 * @param settlement - Settlement date.
 * @returns An id inside the contract's character set.
 * Side effects: none.
 */
function actionId(kind: FundingAction["kind"], sourceId: string, settlement: IsoDate): string {
  const prefix =
    kind === "savings_transfer" ? "xfer" : kind === "existing_credit_line" ? "draw" : "sale";
  return `${prefix}-${sourceId}-${settlement}`.slice(0, 81);
}

/**
 * @param lot - Immutable lot description.
 * @returns A copy the filler can shrink.
 * Side effects: none.
 */
function toMutable(lot: SellableLot): MutableLot {
  return {
    ...lot,
    remainingTicks: parseQuantity(lot.quantity),
    remainingBasisCents: lot.basisCents,
  };
}

/**
 * Sums actions that share an id. Two gaps can settle from the same account on the same morning.
 *
 * @param actions - Actions in the order they were created.
 * @returns One action per id, amounts added, original order kept.
 * Side effects: none.
 */
function mergeActions(actions: readonly FundingAction[]): FundingAction[] {
  const order: string[] = [];
  const merged = new Map<string, FundingAction>();
  for (const action of actions) {
    const existing = merged.get(action.id);
    if (!existing) {
      merged.set(action.id, { ...action });
      order.push(action.id);
      continue;
    }
    existing.amountCents = cents(existing.amountCents + action.amountCents);
  }
  return order.map((id) => merged.get(id) as FundingAction);
}

/**
 * @param values - Flags that may repeat.
 * @returns The same flags once, in first-seen order.
 * Side effects: none.
 */
function unique(values: string[]): string[] {
  return [...new Set(values)];
}
