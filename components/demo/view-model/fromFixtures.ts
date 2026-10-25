/**
 * @module
 * Builds the demo screen model from committed fixtures and local UI state.
 *
 * This is the integration seam. Panels import `DemoScreenModel` only.
 * Replace `buildDemoScreenModel` when `GET /api/workspace` and `POST /api/plan`
 * exist. Do not teach the panels a second prop shape.
 *
 * Arithmetic in this file is labeled `fixture-arithmetic`. It restates the
 * oracle (early top-up, then the remainder, horizon floors). It is not
 * `optimizeFunding`. Unpublished figures stay `null`.
 */
import {
  addCents,
  cents,
  formatUsd,
  subtractCents,
  type FinancialAccount,
  type Obligation,
  type ProviderHealth,
} from "@/lib/contracts";
import type { AlexOracle, JordanOracle, PersonaSeed } from "@/lib/demo";
import type { DemoState } from "@/components/demo/state/types";
import {
  formatAnnualRate,
  formatLongDate,
  formatRatio,
  formatScenarioTime,
  formatShortDate,
} from "@/components/demo/view-model/format";
import {
  ALEX_AFTER_PAYCHECK_ID,
  ALEX_CARD_UTILITIES_ID,
  ALEX_PLAN_V1_ID,
  ALEX_PLAN_V2_ID,
  ALEX_TOP_UP_ID,
  EMERGENCY_EXPENSE_CENTS,
  FIXTURE_SESSION_ID,
  fixtureFingerprint,
} from "@/components/demo/view-model/ids";
import type {
  AccountCardModel,
  ActivityModel,
  ApprovalModel,
  AskModel,
  AutopilotModel,
  BannerModel,
  CapitalModel,
  ComparisonRowModel,
  DemoScreenModel,
  ForecastModel,
  ForecastPointModel,
  MoneySlot,
  ObligationRowModel,
  StrategyColumnModel,
  WorkRowModel,
} from "@/components/demo/view-model/types";

/** Inputs for the fixture screen builder. */
export interface DemoScreenInput {
  state: DemoState;
  alexSeed: PersonaSeed;
  alexOracle: AlexOracle;
  jordanSeed: PersonaSeed;
  jordanOracle: JordanOracle;
}

const CLAUDE_DISCLAIMER =
  "This offline screen does not call Claude. The answer quotes fixture evidence ids.";

/**
 * Maps fixture state onto the screen model.
 *
 * @param input - Reducer state plus the two parsed seeds and oracles.
 * @returns A complete screen model. Missing engine figures are null slots.
 * Side effects: none.
 */
export function buildDemoScreenModel(input: DemoScreenInput): DemoScreenModel {
  const autopilot = buildAutopilot(input);
  const capital = buildCapital(input);
  const activity = buildActivity(input);
  const ask = buildAsk(input);
  const pendingWorks = autopilot.works.filter(
    (row) => !row.invalidated && row.statusLabel === "Needs approval",
  ).length;
  const persona = input.state.personaId === "alex" ? input.alexSeed : input.jordanSeed;
  const horizonDays = input.state.personaId === "alex" ? 60 : input.state.jordan.horizonDays;

  return {
    sourceLabel: "Fixture oracle · finance engine not running · no provider connected",
    personaId: input.state.personaId,
    displayName: persona.displayName,
    scenarioLabel: persona.scenarioLabel,
    asOfLabel: formatLongDate(persona.asOfDate),
    horizonLabel: `${horizonDays} days`,
    fictional: true,
    snapshotVersion: input.state.snapshotVersion,
    section: input.state.section,
    providers: fixtureProviders(input.state.alex.payroll === "delayed"),
    navCounts: {
      autopilot: pendingWorks,
      capital: input.state.jordan.inputsDirty ? 1 : 0,
      activity: input.state.audit.length,
      ask: input.state.askPromptId ? 1 : 0,
    },
    autopilot,
    capital,
    activity,
    ask,
    approval: buildApproval(input, autopilot),
    stressMenuOpen: input.state.stressMenuOpen,
    helpOpen: input.state.helpOpen,
    emergencyActive: input.state.alex.emergencyExpense,
    emergencyNote: input.state.alex.emergencyExpense
      ? `Unexpected expense of ${usd(cents(EMERGENCY_EXPENSE_CENTS))} is the plan's stress input. The oracle does not reprice it, so approval is blocked.`
      : null,
    statusNote: null,
    stressItems: [
      {
        id: "payroll_delayed",
        label: "Delay paycheck by 8 days",
        detail: `payroll_delayed · ${formatShortDate(input.alexOracle.onTimePayroll.paycheckDate)} → ${formatShortDate(input.alexOracle.delayedPayroll.shiftedExpectedOn)}`,
        action: "delay-payroll",
      },
      {
        id: "emergency_expense",
        label: `Unexpected ${usd(cents(EMERGENCY_EXPENSE_CENTS))} expense`,
        detail: "emergency_expense · invalidates the plan · no new total",
        action: "unexpected-expense",
      },
      {
        id: "reject_transfer",
        label: "Reject transfer",
        detail: "reject_transfer · refuses the current proposal",
        action: "reject-transfer",
      },
      {
        id: "reset",
        label: "Reset profile",
        detail: "Restores the canonical fixture and bumps the snapshot",
        action: "reset",
      },
    ],
  };
}

function buildAutopilot(input: DemoScreenInput): AutopilotModel {
  const { alexOracle: oracle, alexSeed: seed, state } = input;
  const delayed = state.alex.payroll === "delayed";
  const stale = state.alex.emergencyExpense;
  const netCents = delayed
    ? oracle.delayedPayroll.netSavingsContributionCents
    : oracle.onTimePayroll.netSavingsContributionCents;
  const cardDue = formatShortDate(obligation(seed, "alex-card-statement").dueDate);
  const paycheckWas = formatShortDate(oracle.onTimePayroll.paycheckDate);
  const paycheckNow = formatShortDate(oracle.delayedPayroll.shiftedExpectedOn);

  const banner: BannerModel | null = delayed
    ? {
        tone: "risk",
        title: `Payroll projected ${paycheckWas} → now ${paycheckNow}; original plan depends on unavailable inflow.`,
        body: "Rent, utilities, and the full statement stay protected. Checking and savings floors in the oracle are unchanged. This total is the delayed fixture identity, not an optimizer run.",
        before: oracleSlot(
          oracle.onTimePayroll.netSavingsContributionCents,
          "On-time net savings contribution.",
        ),
        after: oracleSlot(
          oracle.delayedPayroll.netSavingsContributionCents,
          "Delayed net savings contribution.",
        ),
      }
    : null;

  const decisionLabel = workStatusLabel(state.alex.decision, false, stale);
  const topUp = oracle.onTimePayroll.earlyTopUp;
  const cardUtilities = minus(oracle.delayedPayroll.netSavingsContributionCents, topUp.amountCents);

  const works: WorkRowModel[] = [
    {
      id: ALEX_TOP_UP_ID,
      code: "v1 · early",
      title: "Savings → Checking · early top-up",
      detail: `Initiate ${formatShortDate(topUp.suggestedInitiateOn)} · settles ${formatShortDate(topUp.bufferedPaymentDate)}, before rent. Minimum in the oracle.`,
      amountCents: topUp.amountCents,
      statusLabel: decisionLabel,
      tone: workTone(state.alex.decision, false, stale),
      invalidated: false,
    },
    delayed
      ? {
          id: ALEX_CARD_UTILITIES_ID,
          code: "v2 · card and utilities",
          title: "Savings → Checking · card and utilities",
          detail: `Initiate ${paycheckWas}. No payroll assumed. Settles by the statement if the transfer lag in the oracle holds.`,
          amountCents: cardUtilities,
          statusLabel: decisionLabel,
          tone: workTone(state.alex.decision, false, stale),
          invalidated: false,
        }
      : {
          id: ALEX_AFTER_PAYCHECK_ID,
          code: "v1 · after paycheck",
          title: "Savings → Checking · after paycheck",
          detail: `Initiate ${paycheckWas} once payroll posts. The paycheck is unconfirmed, so this action is conditional.`,
          amountCents: oracle.onTimePayroll.remainingContributionAfterPaycheckCents,
          statusLabel: decisionLabel,
          tone: workTone(state.alex.decision, false, stale),
          invalidated: false,
        },
  ];

  if (delayed) {
    works.push({
      id: ALEX_AFTER_PAYCHECK_ID,
      code: "v1 · invalidated",
      title: "Savings → Checking · after paycheck",
      detail: "Plan v1 action. It depended on October 30 payroll.",
      amountCents: oracle.onTimePayroll.remainingContributionAfterPaycheckCents,
      statusLabel: "Invalidated",
      tone: "danger",
      invalidated: true,
    });
  }

  const savingsHorizon = delayed
    ? oracle.delayedPayroll.horizonSavingsCents
    : minus(oracle.savingsBalanceCents, netCents);
  const checkingHorizon = delayed
    ? oracle.delayedPayroll.horizonCheckingCents
    : oracle.checkingFloorCents;

  return {
    kicker: delayed
      ? `Replanned · v1 → v2 · ${fixtureFingerprint([ALEX_PLAN_V2_ID, "payroll-delayed"])}`
      : `Conditional plan v1 · ${fixtureFingerprint([ALEX_PLAN_V1_ID, "on-time"])}`,
    heading: delayed
      ? `Payroll projected ${paycheckWas} → now ${paycheckNow}. The original plan depends on an inflow that is not there.`
      : `Plan v1 covers rent, utilities, and the full ${cardDue} card statement.`,
    lede: delayed
      ? "Every dependent action on plan v1 is flagged. Plan v2 uses the delayed oracle and still needs a person to approve it."
      : "It depends on expected payroll that stays unconfirmed until it posts. Every dependent action is flagged.",
    planLabel: delayed ? "Funding plan v2 · replanned" : "Funding plan v1 · conditional",
    net: oracleSlot(netCents, delayed ? "Delayed oracle total." : "On-time oracle total."),
    banner,
    accounts: alexAccounts(seed, oracle),
    forecast: alexForecast(seed, oracle, delayed),
    safeToSpend: {
      amount: pendingSlot(
        "Safe-to-spend is the protected lane. Agent A has not published it. This screen will not invent one.",
      ),
      detail:
        "Protected lane excludes unconfirmed payroll. Conditional headroom is not a spendable number.",
    },
    obligations: alexObligations(seed, oracle, delayed),
    obligationsTotal: oracleSlot(
      oracle.obligationsTotalCents,
      "Rent, utilities, and the statement.",
    ),
    works,
    horizon: [
      {
        label: "Net savings contribution",
        amount: oracleSlot(netCents, "Published funding identity."),
        detail: delayed
          ? `${usd(topUp.amountCents)} early top-up + ${usd(cardUtilities)} for card and utilities.`
          : `${usd(topUp.amountCents)} early top-up + ${usd(oracle.onTimePayroll.remainingContributionAfterPaycheckCents)} after paycheck.`,
      },
      {
        label: "Savings at horizon",
        amount: delayed
          ? oracleSlot(savingsHorizon, "Delayed oracle horizon savings.")
          : mathSlot(savingsHorizon, "Savings balance minus the on-time net contribution."),
        detail: `Floor ${usd(oracle.savingsFloorCents)} held.`,
      },
      {
        label: "Lowest checking",
        amount: delayed
          ? oracleSlot(checkingHorizon, "Delayed oracle horizon checking.")
          : oracleSlot(checkingHorizon, "Checking floor, held on the funded path."),
        detail: "Floor held on the funded path.",
      },
    ],
    strategies: alexStrategies(oracle, seed, delayed, stale),
    recommendation: {
      title: recommendationTitle(state.alex.decision, delayed, stale),
      body: recommendationBody(oracle, delayed, stale),
      checks: [
        `Checking floor ${usd(oracle.checkingFloorCents)} maintained on the funded path`,
        `Savings floor ${usd(oracle.savingsFloorCents)} maintained`,
        "No investments sold, no borrowing",
      ],
      approveLabel: "Review and approve",
      approveDisabled: state.alex.decision !== "pending" || stale,
      disabledReason: stale
        ? "Plan needs review. The expense has no oracle total."
        : state.alex.decision === "approved"
          ? "Already approved. Execution is still withheld."
          : state.alex.decision === "rejected"
            ? "This proposal was rejected."
            : null,
      approved: state.alex.decision === "approved",
    },
    creao: {
      pending: delayed,
      title: delayed ? "CREAO investigating" : "CREAO idle",
      body: delayed
        ? "The chip is pending so the recovery path is visible. CREAO is not configured, no request was sent, and there is no run id. This is not a completed agent run. Approval does not wait on it."
        : "No recovery run is open. CREAO is not configured.",
    },
    replanPulse: state.alex.replanPulse,
  };
}

function alexAccounts(seed: PersonaSeed, oracle: AlexOracle): AccountCardModel[] {
  const checking = account(seed, "alex-checking");
  const savings = account(seed, "alex-savings");
  const card = account(seed, "alex-card");
  const brokerage = account(seed, "alex-brokerage");
  const checkingBalance = requiredCents(checking.balanceCents, checking.id);
  const savingsBalance = requiredCents(savings.balanceCents, savings.id);
  const aboveChecking = minus(checkingBalance, oracle.checkingFloorCents);
  return [
    {
      id: checking.id,
      name: "Checking",
      amountCents: checkingBalance,
      caption: `Floor ${usd(oracle.checkingFloorCents)} · ${usd(aboveChecking)} above floor`,
      badge: "Fictional scenario",
    },
    {
      id: savings.id,
      name: "Savings",
      amountCents: savingsBalance,
      caption: `Floor ${usd(oracle.savingsFloorCents)} · ${savings.apy === undefined ? "APY not provided" : `${formatAnnualRate(savings.apy)} APY (assumed)`}`,
      badge: "Fictional scenario",
    },
    {
      id: card.id,
      name: "Credit card",
      amountCents: requiredCents(card.currentBalanceCents, card.id),
      caption: `Current · statement ${usd(requiredCents(card.statementBalanceCents, card.id))} due ${formatShortDate(card.dueDate ?? oracle.delayedPayroll.delayedBeyondObligation)} · min ${usd(requiredCents(card.minimumDueCents, card.id))}`,
      badge: "Fictional scenario",
    },
    {
      id: brokerage.id,
      name: "Brokerage",
      amountCents: requiredCents(brokerage.marketValueCents, brokerage.id),
      caption: "Disabled for routine funding",
      badge: "Fictional scenario",
    },
  ];
}

function alexForecast(seed: PersonaSeed, oracle: AlexOracle, delayed: boolean): ForecastModel {
  const rent = obligation(seed, "alex-rent");
  const utilities = obligation(seed, "alex-utilities");
  const card = obligation(seed, "alex-card-statement");
  const open = oracle.checkingBalanceCents;
  const topUp = oracle.onTimePayroll.earlyTopUp.amountCents;
  const afterTopUp = plus(open, topUp);
  const afterRent = minus(afterTopUp, rent.amountCents);
  const bills = plus(utilities.amountCents, card.amountCents);
  const point = (date: string, checkingCents: number, label: string): ForecastPointModel => ({
    date,
    dateLabel: formatShortDate(date),
    checkingCents,
    label,
  });

  const shared = [
    point(oracle.asOfDate, open, "Opening checking"),
    point(oracle.onTimePayroll.earlyTopUp.suggestedInitiateOn, afterTopUp, "After early top-up"),
    point(oracle.onTimePayroll.earlyTopUp.bufferedPaymentDate, afterRent, "After buffered rent"),
  ];

  if (!delayed) {
    const afterPay = plus(afterRent, oracle.onTimePayroll.paycheckCents);
    const afterSecond = plus(
      afterPay,
      oracle.onTimePayroll.remainingContributionAfterPaycheckCents,
    );
    const afterBills = minus(afterSecond, bills);
    return {
      caption:
        "Schematic anchors from the on-time oracle and the plan's stated order. Not a daily projector run.",
      floorCents: oracle.checkingFloorCents,
      floorLabel: `Floor ${usd(oracle.checkingFloorCents)}`,
      series: [
        {
          id: "conditional",
          label: "Conditional lane · expected income",
          dashed: false,
          points: [
            ...shared,
            point(oracle.onTimePayroll.paycheckDate, afterPay, "Paycheck, still unconfirmed"),
            point(card.dueDate, afterBills, "After bills and the second transfer"),
          ],
        },
        {
          id: "protected",
          label: "Protected lane · confirmed only",
          dashed: true,
          points: shared,
        },
      ],
      breachTitle: null,
      breachBody: null,
    };
  }

  const transfer = minus(oracle.delayedPayroll.netSavingsContributionCents, topUp);
  const afterTransfer = plus(afterRent, transfer);
  const afterBills = minus(afterTransfer, bills);
  const latePay = plus(afterBills, oracle.onTimePayroll.paycheckCents);
  return {
    caption:
      "Schematic anchors for the delayed oracle. The late paycheck is still unconfirmed. Not a daily projector run.",
    floorCents: oracle.checkingFloorCents,
    floorLabel: `Floor ${usd(oracle.checkingFloorCents)}`,
    series: [
      {
        id: "conditional",
        label: "Plan v2 · savings fund the bills",
        dashed: false,
        points: [
          ...shared,
          point(
            oracle.onTimePayroll.paycheckDate,
            afterTransfer,
            "Card and utilities transfer, no payroll",
          ),
          point(card.dueDate, afterBills, "Statement paid, floor held"),
          point(
            oracle.delayedPayroll.shiftedExpectedOn,
            latePay,
            "Delayed paycheck, still unconfirmed",
          ),
        ],
      },
      {
        id: "protected",
        label: "Protected lane · confirmed only",
        dashed: true,
        points: shared,
      },
    ],
    breachTitle: "Protected lane does not count the missing paycheck",
    breachBody:
      "Plan v1 would spend October 30 payroll that this scenario moves to November 7. The oracle keeps the plan feasible by raising the savings contribution. No shortfall dollar is invented here.",
  };
}

function alexObligations(
  seed: PersonaSeed,
  oracle: AlexOracle,
  delayed: boolean,
): ObligationRowModel[] {
  const rent = obligation(seed, "alex-rent");
  const utilities = obligation(seed, "alex-utilities");
  const card = obligation(seed, "alex-card-statement");
  const payroll = seed.inflows.find((inflow) => inflow.id === oracle.onTimePayroll.paycheckId);
  const later = seed.inflows.find(
    (inflow) => inflow.id === oracle.notPartOfFundingIdentity.laterPaycheckId,
  );
  const topUp = oracle.onTimePayroll.earlyTopUp;
  const rows: ObligationRowModel[] = [
    {
      id: rent.id,
      eyebrow: formatShortDate(rent.dueDate),
      title: rent.title,
      detail: `Due ${formatShortDate(rent.dueDate)} · pay by ${formatShortDate(topUp.bufferedPaymentDate)} (${seed.policy.paymentBufferDays}-business-day buffer in the oracle).`,
      amountCents: rent.amountCents,
      signed: "out",
      statusLabel: "Protected",
      tone: "positive",
    },
    {
      id: utilities.id,
      eyebrow: formatShortDate(utilities.dueDate),
      title: utilities.title,
      detail: `Due ${formatShortDate(utilities.dueDate)}. The engine applies the ${seed.policy.paymentBufferDays}-business-day buffer when it schedules.`,
      amountCents: utilities.amountCents,
      signed: "out",
      statusLabel: "Protected",
      tone: "positive",
    },
    {
      id: card.id,
      eyebrow: formatShortDate(card.dueDate),
      title: card.title,
      detail: `Due ${formatShortDate(card.dueDate)} · full ${usd(card.amountCents)} statement, not the ${usd(requiredCents(card.minimumPaymentCents, card.id))} minimum.`,
      amountCents: card.amountCents,
      signed: "out",
      statusLabel: "Protected",
      tone: "positive",
    },
  ];
  if (payroll) {
    rows.push({
      id: payroll.id,
      eyebrow: delayed
        ? formatShortDate(oracle.delayedPayroll.shiftedExpectedOn)
        : formatShortDate(payroll.expectedOn),
      title: "Payroll (inflow)",
      detail: delayed
        ? `Expected ${formatShortDate(oracle.delayedPayroll.shiftedExpectedOn)} · delayed ${oracle.delayedPayroll.demoDelayDays} days · unconfirmed.`
        : `Expected ${formatShortDate(payroll.expectedOn)} · unconfirmed until posted.`,
      amountCents: payroll.amountCents,
      signed: "in",
      statusLabel: delayed ? "Delayed" : "Expected",
      tone: "risk",
    });
  }
  if (later) {
    rows.push({
      id: later.id,
      eyebrow: formatShortDate(later.expectedOn),
      title: "Later paycheck",
      detail: "Not part of the on-time or delayed funding identity.",
      amountCents: later.amountCents,
      signed: "in",
      statusLabel: "Outside identity",
      tone: "neutral",
    });
  }
  return rows;
}

function alexStrategies(
  oracle: AlexOracle,
  seed: PersonaSeed,
  delayed: boolean,
  stale: boolean,
): StrategyColumnModel[] {
  const net = delayed
    ? oracle.delayedPayroll.netSavingsContributionCents
    : oracle.onTimePayroll.netSavingsContributionCents;
  const minimum = requiredCents(account(seed, "alex-card").minimumDueCents, "alex-card");
  return [
    {
      id: "staged-savings",
      eyebrow: stale ? "Needs review" : "Selected",
      title: "Staged savings top-up",
      body: delayed
        ? "Early rent top-up, then card and utilities from savings. Payroll is not counted."
        : "Early rent top-up, then a second transfer after the paycheck posts.",
      tone: stale ? "plain" : "selected",
      cost: oracleSlot(
        net,
        "Oracle net savings contribution. This offline screen does not recompute forgone yield.",
      ),
      taxDragCents: null,
    },
    {
      id: "checking-only",
      eyebrow: "Baseline",
      title: "Checking only",
      body: "Paying the bills from checking alone crosses the checking floor before the statement. The oracle calls the delayed plan feasible only because savings move.",
      tone: "plain",
      cost: pendingSlot("No feasible checking-only cost. The baseline is infeasible."),
      taxDragCents: null,
    },
    {
      id: "minimum",
      eyebrow: "Alt",
      title: "Pay card minimum",
      body: "Leaves the rest of the statement unpaid. Grace is assumed only when the statement is paid in full, so this is not full coverage.",
      tone: "plain",
      cost: oracleSlot(minimum, "Seed minimum due. Not a funding plan."),
      taxDragCents: null,
    },
    {
      id: "excluded",
      eyebrow: "Excluded",
      title: "Brokerage and borrowing",
      body: "Brokerage is disabled for routine funding. Policy refuses sales and borrowing. Hypothetical credit is not in this persona.",
      tone: "excluded",
      cost: pendingSlot("Excluded. No cost is shown for an instrument the policy refuses."),
      taxDragCents: null,
    },
  ];
}

function buildCapital(input: DemoScreenInput): CapitalModel {
  const { jordanOracle: oracle, jordanSeed: seed, state } = input;
  const drop = oracle.stressMarketDrop;
  const securities = oracle.securitiesMarketValueCents;
  const stressed = cents(Math.round(securities * (1 - drop)));
  const need = oracle.needCents;
  const limit = oracle.sbloc.availableCents;
  const maxLtv = oracle.sbloc.maxLtv;
  const capacity = (portfolio: number) => cents(Math.min(limit, Math.round(portfolio * maxLtv)));
  const headroom = cents(Math.round(stressed * maxLtv) - need);
  const lotLines = oracle.lots.map((lot) => {
    const gain = minus(lot.marketValueCents, lot.costBasisCents);
    return `${lot.id} · market ${usd(lot.marketValueCents)} · basis ${usd(lot.costBasisCents)} · unrealized ${usd(gain)} on the scenario mark`;
  });
  const checking = account(seed, "jordan-checking");
  const savings = account(seed, "jordan-savings");
  const property = seed.properties[0];
  const btc = seed.holdings.find((holding) => holding.symbol === "BTC");
  const eth = seed.holdings.find((holding) => holding.symbol === "ETH");
  const notComputed = pendingSlot(
    "This offline fixture leaves Jordan's cost unpublished. A live session publishes estimatedCostCents, which includes illustrative federal tax on sales.",
  );

  const strategies: StrategyColumnModel[] = [
    {
      id: "cash_and_tax_lot_sale",
      eyebrow: "1 · Comparison",
      title: "Cash and a specific lot",
      body: `Protected cash ${usd(oracle.protectedSpendableCashCents)} plus a sale. Lot-level gain is shown from the marks. This offline screen does not recompute illustrative tax. Ranking waits on the live engine.`,
      tone: "plain",
      cost: notComputed,
      taxDragCents: null,
    },
    {
      id: "hybrid",
      eyebrow: "2 · Comparison",
      title: "Hybrid",
      body: "A mix of cash, a smaller sale, and the existing securities-backed line. This offline screen does not reprice the blend.",
      tone: "plain",
      cost: notComputed,
      taxDragCents: null,
    },
    {
      id: "existing_line",
      eyebrow: "3 · Comparison",
      title: "Existing securities line",
      body: `${formatAnnualRate(oracle.sbloc.apr)} variable · limit ${usd(oracle.sbloc.limitCents)} · fictional pre-approved scenario line, not a live offer. Principal would remain owed.`,
      tone: "plain",
      cost: notComputed,
      taxDragCents: null,
    },
    {
      id: "hypothetical_heloc",
      eyebrow: "Excluded",
      title: "Hypothetical home equity line",
      body: oracle.hypotheticalHeloc.requiredLabel,
      tone: "excluded",
      cost: pendingSlot("Excluded from feasibility. An application would be required."),
      taxDragCents: null,
    },
  ];

  const comparison: ComparisonRowModel[] = [
    {
      id: "cash_and_tax_lot_sale",
      strategy: "Cash + lot sale",
      cost: notComputed,
      taxDragCents: null,
      risk: "Concentrated sale · tax unpublished on this fixture",
      status: "Awaiting engine",
      excluded: false,
    },
    {
      id: "hybrid",
      strategy: "Hybrid",
      cost: notComputed,
      taxDragCents: null,
      risk: "Variable rate · mix unpublished on this fixture",
      status: "Awaiting engine",
      excluded: false,
    },
    {
      id: "existing_line",
      strategy: "Existing securities line",
      cost: notComputed,
      taxDragCents: null,
      risk: "Collateral · principal still owed",
      status: "Awaiting engine",
      excluded: false,
    },
    {
      id: oracle.hypotheticalHeloc.id,
      strategy: "Hypothetical HELOC",
      cost: pendingSlot(oracle.hypotheticalHeloc.requiredLabel),
      taxDragCents: null,
      risk: "Not an existing facility",
      status: oracle.hypotheticalHeloc.requiredLabel,
      excluded: true,
    },
  ];

  return {
    heading: "How would you fund a major purchase without breaking reserves?",
    asOfLabel: formatLongDate(oracle.asOfDate),
    assets: [
      {
        id: "cash",
        name: "Cash above reserves",
        amountCents: oracle.protectedSpendableCashCents,
        badge: "Fictional scenario",
        lines: [
          `Checking ${usd(requiredCents(checking.balanceCents, checking.id))} · floor ${usd(seed.policy.checkingFloorCents)}`,
          `Savings ${usd(requiredCents(savings.balanceCents, savings.id))} · floor ${usd(seed.policy.savingsFloorCents)}`,
        ],
      },
      {
        id: "securities",
        name: "Stocks and ETFs",
        amountCents: oracle.securitiesMarketValueCents,
        badge: "Fictional scenario",
        lines: lotLines,
      },
      {
        id: "crypto",
        name: "Crypto",
        amountCents: oracle.cryptoMarketValueCents,
        badge: "Fictional scenario",
        lines: [
          btc
            ? `BTC ${btc.units} · mark ${usd(btc.unitPriceCents)} · not a live quote`
            : "BTC not provided",
          eth
            ? `ETH ${eth.units} · mark ${usd(eth.unitPriceCents)} · not a live quote`
            : "ETH not provided",
        ],
      },
      {
        id: "property",
        name: "Property equity",
        amountCents: oracle.propertyEquityCents,
        badge: "Not spendable",
        lines: [
          property?.estimatedValueCents !== undefined
            ? `Estimate ${usd(property.estimatedValueCents)} · mortgage ${usd(property.outstandingMortgageCents)} · ${property.valuationMethod.replaceAll("_", " ")} · ${property.estimateDate ?? "date not provided"}`
            : "Property estimate not provided",
          "Equity is not cash and cannot hit a due date.",
        ],
      },
      {
        id: oracle.sbloc.accountId,
        name: "Existing securities line",
        amountCents: oracle.sbloc.availableCents,
        badge: "Fictional scenario",
        lines: [
          `Limit ${usd(oracle.sbloc.limitCents)} · ${formatAnnualRate(oracle.sbloc.apr)} ${oracle.sbloc.rateVariability}`,
          `Covenant ${formatAnnualRate(oracle.sbloc.maxLtv)} LTV · not a live credit offer`,
        ],
      },
    ],
    amountCents: state.jordan.amountCents,
    horizonDays: state.jordan.horizonDays,
    repaymentMonths: state.jordan.repaymentMonths,
    keepFloors: state.jordan.keepFloors,
    inputsDirty: state.jordan.inputsDirty,
    dirtyNote: state.jordan.inputsDirty
      ? "Inputs changed. The engine has not rerun, so every cost stays unpublished."
      : "Amounts below are the committed oracle. Costs stay unpublished.",
    recommendedLabel: "No strategy is marked cheapest. costOracle is null.",
    strategies,
    comparison,
    helocLabel: oracle.hypotheticalHeloc.requiredLabel,
    safeToSpend: pendingSlot(
      "Safe to spend is an engine figure. This fixture screen does not publish it.",
    ),
    valuation: property
      ? {
          method: property.valuationMethod.replaceAll("_", " "),
          date: property.estimateDate ?? "Not provided",
        }
      : null,
    stress: {
      active: state.jordan.marketDrop,
      illustrative: true,
      note: "Fixture arithmetic on the oracle's 25% stress. Not an engine valuation and not a live mark.",
      securitiesBefore: securities,
      securitiesAfter: stressed,
      ltvBeforeLabel: formatRatio(need, securities),
      ltvAfterLabel: formatRatio(need, stressed),
      borrowingBefore: capacity(securities),
      borrowingAfter: capacity(stressed),
      headroomAfter: headroom,
      thresholdLabel: `${formatAnnualRate(maxLtv)} LTV`,
      rankNote:
        "The line can stay inside the covenant in this illustration. That does not choose a winner. The engine has not ranked the three families.",
    },
    askPromptId: "line",
  };
}

function buildActivity(input: DemoScreenInput): ActivityModel {
  const { state, alexOracle: oracle } = input;
  const delayed = state.alex.payroll === "delayed";
  const net = delayed
    ? oracle.delayedPayroll.netSavingsContributionCents
    : oracle.onTimePayroll.netSavingsContributionCents;
  const savingsAfter = delayed
    ? oracle.delayedPayroll.horizonSavingsCents
    : minus(oracle.savingsBalanceCents, net);
  const checkingAfter = delayed
    ? oracle.delayedPayroll.horizonCheckingCents
    : oracle.checkingFloorCents;
  const planId = delayed ? ALEX_PLAN_V2_ID : ALEX_PLAN_V1_ID;
  const creao =
    state.alex.payroll === "delayed"
      ? "Pending on this offline screen · no run id"
      : "Idle on this offline screen";

  return {
    rows: state.audit.map((event) => ({
      id: event.id,
      timeLabel: formatScenarioTime(event.timestamp),
      actor: event.actor,
      title: deltaText(event.delta, "title", event.eventType),
      detail: deltaText(event.delta, "detail", event.reasonCode),
      allowed: event.allowed,
      reasonCode: event.reasonCode,
      badges: [event.allowed ? "Allowed" : "Denied", event.eventType.replaceAll("_", " ")],
    })),
    diff:
      state.personaId === "jordan"
        ? [
            {
              label: "Securities mark",
              beforeCents: input.jordanOracle.securitiesMarketValueCents,
              afterCents: state.jordan.marketDrop
                ? cents(
                    Math.round(
                      input.jordanOracle.securitiesMarketValueCents *
                        (1 - input.jordanOracle.stressMarketDrop),
                    ),
                  )
                : input.jordanOracle.securitiesMarketValueCents,
            },
          ]
        : [
            {
              label: "Checking",
              beforeCents: oracle.checkingBalanceCents,
              afterCents: checkingAfter,
            },
            {
              label: "Savings",
              beforeCents: oracle.savingsBalanceCents,
              afterCents: savingsAfter,
            },
          ],
    diffNote:
      state.personaId === "jordan"
        ? "Illustrative mark only. Property equity is not spendable. This offline screen has not priced a sale."
        : "Opening balances versus the oracle horizon for the active funding identity. Not a posted ledger.",
    proof: [
      {
        label: "Input scenario hash",
        value: fixtureFingerprint([planId, String(state.snapshotVersion), state.alex.payroll]),
      },
      { label: "Forecast version", value: delayed ? "fixture-v2" : "fixture-v1" },
      { label: "Chosen candidate", value: planId },
      { label: "Snapshot", value: `v${state.snapshotVersion} · ${FIXTURE_SESSION_ID}` },
      { label: "Nessie", value: "Offline screen · simulation only · nothing posted" },
      { label: "CREAO", value: creao },
      { label: "Claude", value: "Offline screen · answers are fixture quotations" },
    ],
    baselines: [
      {
        id: "checking_then_savings",
        title: "Staged savings",
        detail: "Oracle identity. This offline screen does not recompute forgone yield.",
        tone: state.alex.emergencyExpense ? "neutral" : "positive",
      },
      {
        id: "checking_only",
        title: "Checking only",
        detail: "Infeasible. The checking floor breaks.",
        tone: "danger",
      },
      {
        id: "fixed_due_date",
        title: "Card minimum only",
        detail: "Not full coverage.",
        tone: "danger",
      },
    ],
  };
}

function buildAsk(input: DemoScreenInput): AskModel {
  const alex = input.state.personaId === "alex";
  const prompts = alex
    ? [
        { id: "card", label: "Can I still make my card payment?" },
        { id: "stock", label: "Why not sell stock?" },
        { id: "late", label: "What if income arrives eight days late?" },
      ]
    : [
        { id: "line", label: "Why not just use the credit line?" },
        { id: "heloc", label: "Why is home equity excluded?" },
        { id: "drop", label: "What if markets drop 25%?" },
      ];
  const selected = input.state.askPromptId;
  const answer = selected ? answerFor(selected, input) : null;
  return {
    prompts,
    selectedId: answer ? selected : null,
    answerTitle: answer?.title ?? null,
    answerBody: answer?.body ?? null,
    evidence: answer?.evidence ?? [],
    disclaimer: CLAUDE_DISCLAIMER,
    thinking: false,
  };
}

function answerFor(
  promptId: string,
  input: DemoScreenInput,
): { title: string; body: string; evidence: string[] } | null {
  const oracle = input.alexOracle;
  const delayed = input.state.alex.payroll === "delayed";
  const planId = delayed ? ALEX_PLAN_V2_ID : ALEX_PLAN_V1_ID;
  switch (promptId) {
    case "card":
      return {
        title: "The statement is covered only on the funded path.",
        body: delayed
          ? `Plan ${planId} funds the statement from savings because the October 30 paycheck is not available. The figure is the delayed oracle, ${usd(oracle.delayedPayroll.netSavingsContributionCents)}. It still needs approval, and nothing has posted.`
          : `Plan ${planId} can cover the statement if the early top-up settles and the unconfirmed paycheck arrives. The on-time oracle total is ${usd(oracle.onTimePayroll.netSavingsContributionCents)}.`,
        evidence: [planId, "alex-card-statement", FIXTURE_SESSION_ID],
      };
    case "stock":
      return {
        title: "The brokerage is visible and ineligible.",
        body: "Alex's policy sets allowSales to false, and the brokerage account is fundingEligible false. Selling would be a different product decision. This plan does not use it, and no order is simulated.",
        evidence: [planId, "alex-brokerage", "policy.allowSales"],
      };
    case "late":
      return {
        title: "Eight days late is the delayed oracle.",
        body: `Payroll moves from ${oracle.onTimePayroll.paycheckDate} to ${oracle.delayedPayroll.shiftedExpectedOn}. Savings funding changes from ${usd(oracle.onTimePayroll.netSavingsContributionCents)} to ${usd(oracle.delayedPayroll.netSavingsContributionCents)}. The plan stays feasible in the oracle. Trigger it from Stress test to see the replan.`,
        evidence: [ALEX_PLAN_V1_ID, ALEX_PLAN_V2_ID, "payroll_delayed"],
      };
    case "line":
      return {
        title: "The line is real inside the fiction, and still not priced.",
        body: `Jordan's securities-backed line is an existing fictional facility at ${formatAnnualRate(input.jordanOracle.sbloc.apr)} variable, limit ${usd(input.jordanOracle.sbloc.limitCents)}. Using it would leave principal owed and tie the loan to collateral. costOracle is null, so this page will not call it cheaper or more expensive than a sale.`,
        evidence: [input.jordanOracle.sbloc.accountId, "existing_credit_line"],
      };
    case "heloc":
      return {
        title: input.jordanOracle.hypotheticalHeloc.requiredLabel,
        body: "The home-equity line is hypothetical. eligibleForDueDateFeasibility is false. Property equity is not spendable cash. It cannot enter a feasible ranking.",
        evidence: [input.jordanOracle.hypotheticalHeloc.id],
      };
    case "drop":
      return {
        title: "The 25% stress scales the oracle marks.",
        body: "Capital Studio can show that illustration. It is fixture arithmetic, not a live quote and not an engine valuation. It does not pick a winning strategy.",
        evidence: ["market_drop_25pct", "jordan-brokerage"],
      };
    default:
      return null;
  }
}

function buildApproval(input: DemoScreenInput, autopilot: AutopilotModel): ApprovalModel {
  const { state, alexOracle: oracle } = input;
  const delayed = state.alex.payroll === "delayed";
  const stale = state.alex.emergencyExpense;
  const planId = delayed ? ALEX_PLAN_V2_ID : ALEX_PLAN_V1_ID;
  const version = delayed ? 2 : 1;
  const disabled = state.alex.decision !== "pending" || stale;
  return {
    open: state.alex.approvalOpen,
    title: `Approve plan v${version}`,
    total: autopilot.net,
    summary: delayed
      ? "Two transfers from savings. No fees are in the oracle. The paycheck is not assumed."
      : "Conditional on October 30 payroll. The early top-up does not depend on it.",
    rows: autopilot.works
      .filter((row) => !row.invalidated)
      .map((row) => ({
        id: row.id,
        title: row.title,
        detail: row.detail,
        amountCents: row.amountCents,
        statusLabel: row.statusLabel,
      })),
    checks: [
      {
        id: "session",
        label: `Local fixture session ${FIXTURE_SESSION_ID}. This is not a server session check.`,
        passed: true,
      },
      {
        id: "version",
        label: stale
          ? `Snapshot v${state.snapshotVersion} is stale after the expense.`
          : `Snapshot v${state.snapshotVersion} matches this proposal.`,
        passed: !stale,
      },
      {
        id: "idempotency",
        label: "Idempotency key has not been used in this local session.",
        passed: state.alex.decision === "pending",
      },
      {
        id: "checking-floor",
        label: `Checking floor ${usd(oracle.checkingFloorCents)} holds on the oracle's funded path.`,
        passed: !stale,
      },
      {
        id: "savings-floor",
        label: `Savings floor ${usd(oracle.savingsFloorCents)} holds on the oracle's funded path.`,
        passed: !stale,
      },
      {
        id: "instruments",
        label:
          "No investments, borrowing, or unconfirmed income are required for the delayed plan. The on-time plan still flags payroll.",
        passed: delayed && !stale,
      },
      {
        id: "approver",
        label: "The approver is the person at the keyboard. Claude and CREAO cannot approve.",
        passed: true,
      },
    ],
    disabled,
    disabledReason: autopilot.recommendation.disabledReason,
    executionLabel:
      "SIMULATED. This offline screen has no Nessie acknowledgement. Approving records the decision and withholds execution.",
    idempotencyKey: `fixture-approve-${planId}-sv${state.snapshotVersion}`,
  };
}

function fixtureProviders(creaoPending: boolean): ProviderHealth[] {
  return [
    {
      name: "nessie",
      status: "not_configured",
      purpose: "Sandbox bank read and transfer. This offline screen has no key, so nothing posts.",
      liveCallVerified: false,
    },
    {
      name: "claude",
      status: "not_configured",
      purpose: "Explain a plan. This offline screen does not call the model.",
      liveCallVerified: false,
    },
    {
      name: "creao",
      status: "not_configured",
      purpose: creaoPending
        ? "Recovery chip is pending locally. No request was sent and no run id exists."
        : "Recovery investigator. This offline screen does not start a run.",
      liveCallVerified: false,
    },
    {
      name: "crs",
      status: "not_configured",
      purpose: "Credit context. Not configured.",
      liveCallVerified: false,
    },
  ];
}

function recommendationTitle(
  decision: DemoState["alex"]["decision"],
  delayed: boolean,
  stale: boolean,
): string {
  if (stale) {
    return "Plan needs review";
  }
  if (decision === "approved") {
    return delayed ? "Plan v2 approved · simulation only" : "Plan v1 approved · simulation only";
  }
  if (decision === "rejected") {
    return "Proposal rejected";
  }
  return delayed ? "Fund the card statement from savings" : "Top up checking before rent";
}

function recommendationBody(oracle: AlexOracle, delayed: boolean, stale: boolean): string {
  if (stale) {
    return "The unexpected expense has no published funding total. Approval stays disabled until an engine plan exists.";
  }
  if (delayed) {
    return `Rent stays on its buffered date. Utilities and the statement need ${usd(minus(oracle.delayedPayroll.netSavingsContributionCents, oracle.onTimePayroll.earlyTopUp.amountCents))} from savings because payroll lands after the statement.`;
  }
  return `Move ${usd(oracle.onTimePayroll.earlyTopUp.amountCents)} before ${formatShortDate(oracle.onTimePayroll.earlyTopUp.bufferedPaymentDate)} so rent does not break the checking floor. The rest waits on the paycheck.`;
}

function workStatusLabel(
  decision: DemoState["alex"]["decision"],
  invalidated: boolean,
  stale: boolean,
): string {
  if (invalidated) {
    return "Invalidated";
  }
  if (stale) {
    return "Needs review";
  }
  if (decision === "approved") {
    return "Approved · simulation only";
  }
  if (decision === "rejected") {
    return "Rejected";
  }
  return "Needs approval";
}

function workTone(
  decision: DemoState["alex"]["decision"],
  invalidated: boolean,
  stale: boolean,
): WorkRowModel["tone"] {
  if (invalidated || decision === "rejected") {
    return "danger";
  }
  if (stale || decision === "pending") {
    return "risk";
  }
  return "positive";
}

function oracleSlot(amountCents: number, note: string): MoneySlot {
  return { amountCents, source: "fixture-oracle", note };
}

function mathSlot(amountCents: number, note: string): MoneySlot {
  return { amountCents, source: "fixture-arithmetic", note };
}

function pendingSlot(note: string): MoneySlot {
  return { amountCents: null, source: "engine", note };
}

function account(seed: PersonaSeed, id: string): FinancialAccount {
  const found = seed.accounts.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Fixture is missing account ${id}.`);
  }
  return found;
}

function obligation(seed: PersonaSeed, id: string): Obligation {
  const found = seed.obligations.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Fixture is missing obligation ${id}.`);
  }
  return found;
}

function requiredCents(value: number | undefined, id: string): number {
  if (value === undefined) {
    throw new Error(`Fixture account ${id} is missing a balance this screen needs.`);
  }
  return value;
}

/** Formats integer cents. Oracle literals are plain numbers, so they are branded here. */
function usd(amount: number): string {
  return formatUsd(cents(amount));
}

function plus(left: number, right: number): number {
  return addCents(cents(left), cents(right));
}

function minus(left: number, right: number): number {
  return subtractCents(cents(left), cents(right));
}

function deltaText(
  delta: Record<string, unknown> | undefined,
  key: "title" | "detail",
  fallback: string,
): string {
  const value = delta?.[key];
  return typeof value === "string" ? value : fallback;
}
