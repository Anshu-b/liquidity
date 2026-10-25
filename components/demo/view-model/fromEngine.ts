/**
 * @module
 * Screen model from a workspace snapshot and a plan response.
 *
 * Panels still read `DemoScreenModel`. This builder fills the fields Agent C
 * named as engine-owned: savings totals and work rows from the plan actions,
 * the daily forecast, safe-to-spend, strategy costs, the stress quote, and the
 * Convex audit log. `buildDemoScreenModel` in `fromFixtures.ts` stays as the
 * offline fallback.
 */
import {
  cents,
  formatUsd,
  instrumentKeyForHolding,
  type AssetPolicy,
  type AuditEvent,
  type CreatePlanResponse,
  type DailyForecast,
  type FinancialAccount,
  type FundingAction,
  type FundingPlan,
  type ProviderHealth,
  type RecoveryStatusResponse,
  type WorkspaceSnapshot,
} from "@/lib/contracts";
import { autopilotHeading } from "@/components/demo/decision/planCopy";
import type { LiveChrome } from "@/components/demo/state/types";
import {
  formatAnnualRate,
  formatLongDate,
  formatRatio,
  formatScenarioTime,
  formatShortDate,
} from "@/components/demo/view-model/format";
import { EMERGENCY_EXPENSE_CENTS } from "@/components/demo/view-model/ids";
import type {
  AccountCardModel,
  ActivityModel,
  ApprovalModel,
  AuditRowModel,
  AutopilotModel,
  CapitalModel,
  ComparisonRowModel,
  DemoScreenModel,
  GuardrailModel,
  ForecastModel,
  MoneySlot,
  ObligationRowModel,
  StrategyColumnModel,
  WorkRowModel,
} from "@/components/demo/view-model/types";

/** One persona's latest server read. */
export interface PersonaBundle {
  snapshot: WorkspaceSnapshot;
  plan: CreatePlanResponse;
}

/** Inputs for the live screen. Amounts are integer cents from the engine. */
export interface LiveScreenInput {
  alex: PersonaBundle;
  jordan: PersonaBundle | null;
  chrome: LiveChrome;
  providers: ProviderHealth[];
  /** Newest-last or oldest-first. The builder sorts for display. */
  auditEvents: AuditEvent[];
  /** On-time savings total captured before the delay, in cents. Null before the first plan. */
  previousNetCents: number | null;
  /** Actions the delay replaced. Shown as invalidated rows. */
  superseded: FundingAction[];
  /** Where the session rows live. Omitted means the in-memory gateway. */
  store?: "memory" | "convex-http";
  /**
   * Latest `GET /api/recovery` body. Omitted until a scenario starts a run.
   * A fixture body is not a finished sponsor recovery.
   */
  recovery?: RecoveryStatusResponse | null;
}

/**
 * Recovery chip for the live screen.
 *
 * @param delayed - True after a payroll delay, before a recovery body exists.
 * @param recovery - Latest recovery read. Null means no run has been stored yet.
 * @returns The chip. A fixture or failed read says no sponsor proposal was stored.
 *   A live `completed` read shows the six proposal fields.
 * Side effects: none.
 */
export function recoveryCreao(
  delayed: boolean,
  recovery: RecoveryStatusResponse | null | undefined,
): AutopilotModel["creao"] {
  const fields = {
    ...(recovery?.failureCause ? { failureCause: recovery.failureCause } : {}),
    ...(recovery?.comparison ? { comparison: recovery.comparison } : {}),
    ...(recovery?.proposal ? { proposal: recovery.proposal } : {}),
    ...(recovery?.evidence ? { evidence: recovery.evidence } : {}),
    ...(recovery?.nextQuestion ? { nextQuestion: recovery.nextQuestion } : {}),
    ...(recovery?.recommendationSource === "engine"
      ? {}
      : recovery?.proposedCandidateId
        ? { proposedCandidateId: recovery.proposedCandidateId }
        : {}),
    ...(recovery?.recommendedCandidateId
      ? { recommendedCandidateId: recovery.recommendedCandidateId }
      : {}),
    ...(recovery?.recommendationSource
      ? { recommendationSource: recovery.recommendationSource }
      : {}),
    ...(recovery?.warnings && recovery.warnings.length > 0 ? { warnings: recovery.warnings } : {}),
    ...(recovery?.provenance ? { provenance: recovery.provenance } : {}),
  };
  if (!recovery) {
    return {
      pending: delayed,
      title: delayed ? "CREAO investigating" : "CREAO idle",
      body: delayed
        ? "A recovery was requested after the plan changed. The result is not in yet."
        : "No recovery run is open.",
      ...fields,
    };
  }
  const running = recovery.status === "pending" || recovery.status === "running";
  const liveDone = recovery.status === "completed" && recovery.provenance === "live";
  if (liveDone) {
    return {
      pending: false,
      title: "CREAO proposal",
      badge: "Live",
      body:
        recovery.proposal ??
        recovery.analysis ??
        "CREAO returned a proposal. Approval is still required.",
      ...fields,
    };
  }
  if (running) {
    return {
      pending: true,
      title: recovery.status === "running" ? "CREAO running" : "CREAO investigating",
      badge: recovery.status === "running" ? "Running" : "Pending",
      body: recovery.fallbackReason ?? "Waiting for CREAO.",
      ...fields,
    };
  }
  return {
    pending: false,
    title: "CREAO did not finish",
    badge: "Fixture",
    body: recovery.fallbackReason ?? recovery.analysis ?? "No sponsor proposal was stored.",
    ...fields,
  };
}

function sourceLine(input: LiveScreenInput): string {
  const store = input.store === "convex-http" ? "Convex deployment" : "in-memory Convex";
  const live = input.providers.filter((row) => row.provenance === "live").map((row) => row.name);
  const sponsors =
    live.length > 0 ? `live calls: ${live.join(", ")}` : "provider provenance fixture";
  return `Finance engine · optimizeFunding · ${store} · ${sponsors}`;
}

function payrollShift(snapshot: WorkspaceSnapshot): { from: string; to: string } {
  const inflow = snapshot.inflows
    .filter((row) => !row.verified)
    .sort((left, right) => (left.expectedOn < right.expectedOn ? -1 : 1))[0];
  if (!inflow) return { from: "the expected date", to: "eight days later" };
  return {
    from: formatShortDate(inflow.expectedOn),
    to: formatShortDate(addCalendarDays(inflow.expectedOn, 8)),
  };
}

function addCalendarDays(iso: string, days: number): string {
  const parts = iso.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return iso;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Maps a workspace and a plan onto the demo screen.
 *
 * @param input - Alex is required. Jordan may still be loading. Chrome holds no balances.
 * @returns The screen model. Money slots use source `engine`. A missing safe-to-spend stays null.
 * Side effects: none.
 */
export function buildLiveScreenModel(input: LiveScreenInput): DemoScreenModel {
  const { alex, chrome } = input;
  const autopilot = buildAutopilot(input);
  const capital = buildCapital(input);
  const activity = buildActivity(input);
  const pending = autopilot.works.filter(
    (row) => !row.invalidated && row.statusLabel === "Needs approval",
  ).length;
  const persona =
    chrome.personaId === "jordan" && input.jordan
      ? input.jordan.snapshot.persona
      : alex.snapshot.persona;
  const horizonDays = chrome.personaId === "jordan" ? chrome.jordan.horizonDays : 60;

  return {
    sourceLabel: sourceLine(input),
    statusNote: chrome.statusNote,
    personaId: chrome.personaId,
    displayName: persona.displayName,
    scenarioLabel: persona.scenarioLabel,
    asOfLabel: formatLongDate(persona.asOfDate),
    horizonLabel: `${horizonDays} days`,
    fictional: true,
    snapshotVersion:
      chrome.personaId === "jordan" && input.jordan
        ? input.jordan.snapshot.snapshotVersion
        : alex.snapshot.snapshotVersion,
    activityFeed: true,
    section: chrome.section,
    providers: input.providers,
    navCounts: {
      autopilot: pending,
      capital: chrome.jordan.inputsDirty ? 1 : 0,
      activity: input.auditEvents.length,
      ask: chrome.askPromptId ? 1 : 0,
    },
    autopilot,
    capital,
    activity,
    ask: buildAsk(input),
    approval: buildApproval(input, autopilot),
    stressMenuOpen: chrome.stressMenuOpen,
    helpOpen: chrome.helpOpen,
    emergencyActive: chrome.emergency,
    emergencyNote: chrome.emergency
      ? `Unexpected expense of ${usd(EMERGENCY_EXPENSE_CENTS)} was added and the engine recomputed. Nothing has posted.`
      : null,
    stressItems: [
      {
        id: "payroll_delayed",
        label: "Delay paycheck by 8 days",
        detail: "payroll_delayed · eight calendar days on the earliest unverified inflow",
        action: "delay-payroll",
      },
      {
        id: "emergency_expense",
        label: `Unexpected ${usd(EMERGENCY_EXPENSE_CENTS)} expense`,
        detail: "emergency_expense · engine recomputes · nothing posts",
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
        detail: "Restores the canonical seed and bumps the snapshot",
        action: "reset",
      },
    ],
  };
}

function buildAutopilot(input: LiveScreenInput): AutopilotModel {
  const { alex, chrome } = input;
  const plan = alex.plan.plan;
  const net = savingsCents(plan);
  const delayed = chrome.payrollDelayed;
  const decision = decisionOf(alex, chrome);
  const stale = plan.status === "infeasible";
  const floor = alex.snapshot.policies.checkingFloorCents;
  const savingsFloor = alex.snapshot.policies.savingsFloorCents;
  const last = alex.plan.forecast.at(-1);
  const lowest = lowestChecking(alex.plan.forecast);
  const works = workRows(plan, decision, stale, false);
  if (delayed) {
    for (const action of input.superseded) {
      works.push(workRow(action, "Invalidated", "danger", true));
    }
  }
  const before = input.previousNetCents;
  const waiting = delayed && chrome.replanning;
  const shift = payrollShift(alex.snapshot);
  return {
    kicker: delayed
      ? `Replanned · plan v${plan.version}`
      : `Plan v${plan.version} · ${plan.status}`,
    heading: autopilotHeading({
      status: plan.status,
      delayed,
      explanationFacts: plan.explanationFacts,
    }),
    lede: delayed
      ? "Plan actions come from optimizeFunding. Approval is still required. Nothing is posted."
      : "Unverified payroll stays out of the protected lane. Every transfer still needs approval.",
    planLabel: waiting
      ? "Funding plan · recomputing"
      : delayed
        ? `Funding plan v${plan.version} · replanned`
        : `Funding plan v${plan.version} · ${plan.status}`,
    net: waiting
      ? engineSlot(null, "Recomputing savings transfers after the paycheck delay.")
      : engineSlot(
          net,
          delayed
            ? "Delayed savings transfers from the engine."
            : "Savings transfers from the engine.",
        ),
    banner:
      delayed && before !== null
        ? {
            tone: "risk",
            title: `Payroll projected ${shift.from} → now ${shift.to}. The original plan depends on an inflow that is not there.`,
            body: waiting
              ? "The scenario is recorded and optimizeFunding is running. Rent, utilities, and the statement stay in the plan."
              : `Rent, utilities, and the statement stay protected. Checking floor ${usd(floor)} and savings floor ${usd(savingsFloor)} are the policy floors.`,
            before: engineSlot(before, "Savings transfers before the delay."),
            after: waiting
              ? engineSlot(null, "The delayed total is not published until the engine returns.")
              : engineSlot(net, "Savings transfers after the delay."),
          }
        : null,
    accounts: accountCards(alex.snapshot),
    forecast: forecastModel(alex),
    safeToSpend: {
      amount: safeSlot(plan),
      detail: "Protected lane. Unverified payroll, sales, and estimated credit are excluded.",
    },
    obligations: obligationRows(alex.snapshot),
    obligationsTotal: engineSlot(
      alex.snapshot.obligations.reduce((sum, row) => sum + row.amountCents, 0),
      "Obligations on the snapshot.",
    ),
    works,
    horizon: [
      {
        label: "Net savings contribution",
        amount: engineSlot(net, "Sum of savings_transfer actions."),
        detail: `${works.filter((row) => !row.invalidated).length} funding actions in the chosen plan.`,
      },
      {
        label: "Savings at horizon",
        amount: engineSlot(last?.savingsClosingCents ?? null, "Last daily forecast row."),
        detail: `Floor ${usd(savingsFloor)} held.`,
      },
      {
        label: "Lowest checking",
        amount: engineSlot(lowest, "Minimum checking close in the daily forecast."),
        detail: `Floor ${usd(floor)}.`,
      },
    ],
    strategies: strategyColumns([plan, ...alex.plan.candidates].slice(0, 4), plan.id),
    recommendation: {
      title:
        decision === "approved"
          ? `Plan v${plan.version} approved · simulation only`
          : decision === "rejected"
            ? "Proposal rejected"
            : plan.status === "infeasible"
              ? "No feasible funding strategy"
              : delayed
                ? "Fund the bills from savings"
                : "Top up checking before rent",
      body:
        plan.explanationFacts.find((fact) => fact.startsWith("Net savings")) ??
        plan.explanationFacts[0] ??
        "",
      checks: [
        `Checking floor ${usd(floor)} is the policy floor`,
        `Savings floor ${usd(savingsFloor)} is the policy floor`,
        "The engine did not mark the plan executed",
      ],
      approveLabel: "Review and approve",
      approveDisabled: decision !== "pending" || stale,
      disabledReason: stale
        ? "The engine marked this plan infeasible."
        : decision === "approved"
          ? "Already approved. Execution is still withheld."
          : decision === "rejected"
            ? "This proposal was rejected."
            : null,
      approved: decision === "approved",
    },
    creao: recoveryCreao(delayed, input.recovery),
    replanPulse: chrome.replanPulse,
    ...(alex.plan.comparison ? { explanation: alex.plan.comparison } : {}),
    explainContext: { snapshotVersion: alex.snapshot.snapshotVersion, planId: plan.id },
  };
}

function buildCapital(input: LiveScreenInput): CapitalModel {
  const chrome = input.chrome.jordan;
  const bundle = input.jordan;
  if (!bundle) {
    return emptyCapital(chrome);
  }
  const plan = bundle.plan.plan;
  const facts = plan.explanationFacts;
  const strategies = strategyColumns([plan, ...bundle.plan.candidates].slice(0, 4), plan.id);
  const heloc = bundle.plan.excludedInstruments.find((row) => row.id.includes("heloc"));
  const securitiesBefore = factCents(facts, "stress_securities_before_cents") ?? 0;
  const securitiesAfter = factCents(facts, "stress_securities_after_cents") ?? 0;
  const borrowingBefore = factCents(facts, "stress_capacity_before_cents") ?? 0;
  const borrowingAfter = factCents(facts, "stress_capacity_after_cents") ?? 0;
  const headroomAfter = factCents(facts, "stress_headroom_after_cents") ?? 0;
  const need = factCents(facts, "stress_need_cents") ?? chrome.amountCents;
  const property = bundle.snapshot.properties[0];
  return {
    heading: "How would you fund a major purchase without breaking reserves?",
    asOfLabel: formatLongDate(bundle.snapshot.persona.asOfDate),
    assets: assetCards(bundle.snapshot),
    amountCents: chrome.amountCents,
    horizonDays: chrome.horizonDays,
    repaymentMonths: chrome.repaymentMonths,
    keepFloors: chrome.keepFloors,
    inputsDirty: chrome.inputsDirty,
    dirtyNote: chrome.inputsDirty
      ? "Inputs changed. The finance engine is recomputing this plan."
      : "Costs are estimatedCostCents from optimizeFunding.",
    recommendedLabel:
      plan.estimatedCostCents === null
        ? "The engine did not publish a cost for the chosen plan."
        : `Chosen plan ${usd(plan.estimatedCostCents)} modeled cash cost.`,
    strategies,
    comparison: [
      ...strategies.map((strategy) => ({
        id: strategy.id,
        strategy: strategy.title,
        cost: strategy.cost,
        taxDragCents: strategy.taxDragCents,
        risk:
          strategy.tone === "excluded"
            ? "Not an existing facility"
            : "Engine risk flags stay on the plan. Loan principal would remain owed.",
        status:
          strategy.tone === "selected"
            ? "Chosen"
            : strategy.tone === "excluded"
              ? "Excluded"
              : "Compared",
        excluded: strategy.tone === "excluded",
      })),
      {
        id: "heloc-excluded",
        strategy: "Home equity",
        cost: engineSlot(null, "Not ranked. A hypothetical facility cannot fund a due date."),
        taxDragCents: null,
        risk: "Requires an application",
        status: "Excluded",
        excluded: true,
      },
    ] satisfies ComparisonRowModel[],
    helocLabel: heloc?.reason ?? "Not an existing facility—requires application",
    safeToSpend: safeSlot(plan),
    valuation: property
      ? {
          method: property.valuationMethod.replaceAll("_", " "),
          date: property.estimateDate ?? "Not provided",
        }
      : null,
    stress: {
      active: chrome.marketDrop,
      illustrative: true,
      note: chrome.marketDrop
        ? "optimizeFunding ran with a 25% mark haircut. Capacity is quoteExistingDraw. Not a live quote."
        : "The 25% capacity line is quoteExistingDraw on the snapshot marks. The ranking above is unstressed.",
      securitiesBefore,
      securitiesAfter,
      ltvBeforeLabel: formatRatio(need, Math.max(securitiesBefore, 1)),
      ltvAfterLabel: formatRatio(need, Math.max(securitiesAfter, 1)),
      borrowingBefore,
      borrowingAfter,
      headroomAfter,
      thresholdLabel: "50% LTV",
      rankNote:
        plan.estimatedCostCents === null
          ? "No chosen cost."
          : `Chosen ${plan.id} at ${usd(plan.estimatedCostCents)}. Ranking is the engine's enumerated order, not a claim of a global optimum.`,
    },
    askPromptId: "line",
    guardrails: guardrailModel(bundle.snapshot, input.chrome),
    ...(bundle.plan.comparison ? { explanation: bundle.plan.comparison } : {}),
    explainContext: {
      snapshotVersion: bundle.snapshot.snapshotVersion,
      planId: plan.id,
    },
  };
}

function emptyCapital(chrome: LiveChrome["jordan"]): CapitalModel {
  return {
    heading: "How would you fund a major purchase without breaking reserves?",
    asOfLabel: "Loading",
    assets: [],
    amountCents: chrome.amountCents,
    horizonDays: chrome.horizonDays,
    repaymentMonths: chrome.repaymentMonths,
    keepFloors: chrome.keepFloors,
    inputsDirty: false,
    dirtyNote: "Opening Jordan's session.",
    recommendedLabel: "The engine has not run for Jordan yet.",
    strategies: [],
    comparison: [],
    helocLabel: "Not an existing facility—requires application",
    safeToSpend: engineSlot(null, "Jordan's session is still opening."),
    valuation: null,
    stress: {
      active: chrome.marketDrop,
      illustrative: true,
      note: "Waiting for the engine.",
      securitiesBefore: 0,
      securitiesAfter: 0,
      ltvBeforeLabel: "—",
      ltvAfterLabel: "—",
      borrowingBefore: 0,
      borrowingAfter: 0,
      headroomAfter: 0,
      thresholdLabel: "50% LTV",
      rankNote: "No plan yet.",
    },
    askPromptId: "line",
  };
}

function buildActivity(input: LiveScreenInput): ActivityModel {
  const bundle = input.chrome.personaId === "jordan" && input.jordan ? input.jordan : input.alex;
  const version = input.alex.plan.plan.version;
  const rows = [...input.auditEvents]
    .sort((left, right) => (left.timestamp < right.timestamp ? 1 : -1))
    .map((event) => auditRow(event, version));
  const checking = bundle.snapshot.accounts.find((account) => account.kind === "checking");
  const savings = bundle.snapshot.accounts.find((account) => account.kind === "savings");
  const last = bundle.plan.forecast.at(-1);
  return {
    rows,
    diff: [
      {
        label: "Checking",
        beforeCents: checking?.balanceCents ?? 0,
        afterCents: last?.checkingClosingCents ?? checking?.balanceCents ?? 0,
      },
      {
        label: "Savings",
        beforeCents: savings?.balanceCents ?? 0,
        afterCents: last?.savingsClosingCents ?? savings?.balanceCents ?? 0,
      },
    ],
    diffNote: "Opening balances versus the last day of the engine forecast. Not a posted ledger.",
    proof: [
      { label: "Plan", value: bundle.plan.plan.id },
      { label: "Forecast hash", value: bundle.plan.plan.forecastHash },
      { label: "Snapshot", value: String(bundle.snapshot.snapshotVersion) },
    ],
    baselines: [
      {
        id: "executed",
        title: "Not posted",
        detail:
          "Browser execute is refused until a live Nessie acknowledgement. A missing credential stays not configured.",
        tone: "neutral",
      },
    ],
  };
}

function buildAsk(input: LiveScreenInput): DemoScreenModel["ask"] {
  const alex = input.chrome.personaId === "alex";
  const plan = (alex ? input.alex : input.jordan)?.plan.plan;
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
  const selected = input.chrome.askPromptId;
  const thinking = input.chrome.askBusy === true;
  const quote = input.chrome.assistant?.promptId === selected ? input.chrome.assistant : null;
  const facts = plan?.explanationFacts.slice(0, 3) ?? [];
  const provenance = quote?.provenance ?? "fixture";
  return {
    prompts,
    selectedId: selected,
    thinking,
    answerTitle: thinking
      ? null
      : selected
        ? quote
          ? `Claude · ${provenance}`
          : "Quoted from the engine"
        : null,
    answerBody: selected
      ? (quote?.answer ??
        (facts.join(" ") || "The engine has not published explanation facts for this prompt yet."))
      : null,
    evidence: quote ? quote.evidence.slice(0, 6) : plan ? [plan.id, plan.forecastHash] : [],
    disclaimer:
      provenance === "live" && quote
        ? "Provenance: live. This answer is not a funding plan and it cannot approve or move money."
        : "Provenance: fixture. This text is not a completed Claude run and it is not a funding plan.",
    policyDraft: input.chrome.guardrailDraft ?? null,
    notice: input.chrome.guardrailNotice ?? null,
  };
}

function guardrailModel(
  snapshot: WorkspaceSnapshot,
  chrome: LiveScreenInput["chrome"],
): GuardrailModel {
  const accounts = new Map(snapshot.accounts.map((account) => [account.id, account.name]));
  const policies = snapshot.assetPolicies ?? [];
  return {
    policies: policies.map((policy) => ({
      id: policy.id,
      instrumentKey: policy.instrumentKey,
      ruleLabel: ruleLabel(policy),
      scopeLabel: policy.scope.replaceAll("_", " "),
      detail: policy.minUnitsHeld
        ? `Keep at least ${policy.minUnitsHeld} units`
        : policy.collateralDisposition === "exclude"
          ? "Excluded from new collateral"
          : "New collateral needs a separate approval",
    })),
    holdings: snapshot.holdings.map((holding) => {
      let instrumentKey = holding.symbol;
      try {
        instrumentKey = instrumentKeyForHolding(holding);
      } catch {
        instrumentKey = holding.symbol;
      }
      const match = policies.find(
        (policy) => policy.instrumentKey === instrumentKey || policy.holdingId === holding.id,
      );
      return {
        holdingId: holding.id,
        symbol: holding.symbol,
        instrumentKey,
        units: holding.units,
        accountName: accounts.get(holding.accountId) ?? "Account",
        restrictionLabel: match ? ruleLabel(match) : "No restriction",
      };
    }),
    draft: chrome.guardrailDraft ?? null,
    notice: chrome.guardrailNotice ?? null,
    phase: chrome.guardrailPhase ?? "idle",
  };
}

function ruleLabel(policy: AssetPolicy): string {
  if (policy.rule === "never_sell") return "Never sell";
  if (policy.rule === "avoid_selling") return "Avoid selling";
  if (policy.rule === "approval_required") return "Approval required";
  return `Keep at least ${policy.minUnitsHeld ?? "the minimum"} units`;
}

function buildApproval(input: LiveScreenInput, autopilot: AutopilotModel): ApprovalModel {
  const plan = input.alex.plan.plan;
  const decision = decisionOf(input.alex, input.chrome);
  const version = plan.version;
  const disabled = decision !== "pending" || plan.status === "infeasible";
  const work = openWork(input.alex);
  return {
    open: input.chrome.approvalOpen,
    title: `Approve plan v${version}`,
    total: autopilot.net,
    summary:
      "Approval records a user decision in Convex. It does not move money and it does not post.",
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
        label: `Session ${input.alex.snapshot.persona.id} is the cookie persona. The body cannot choose it.`,
        passed: true,
      },
      {
        id: "version",
        label: `Snapshot v${input.alex.snapshot.snapshotVersion} is the counter this plan was stored against.`,
        passed: plan.status !== "infeasible",
      },
      {
        id: "idempotency",
        label: work ? `Work item ${work.id} is ${work.state}.` : "No open work item yet.",
        passed: decision === "pending",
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
      "SIMULATED. Nessie is not configured. Approving records the decision and withholds execution. Nothing is posted to a sandbox.",
    idempotencyKey: `approve-${plan.id}-sv${input.alex.snapshot.snapshotVersion}`.slice(0, 200),
  };
}

function forecastModel(bundle: PersonaBundle): ForecastModel {
  const days = sampleDays(bundle.plan.forecast);
  const floor = bundle.snapshot.policies.checkingFloorCents;
  const toPoints = (pick: (day: DailyForecast) => number) =>
    days.map((day) => ({
      date: day.date,
      dateLabel: formatShortDate(day.date),
      checkingCents: pick(day),
      label: day.events[0] ?? day.date,
    }));
  const breach = bundle.plan.forecast.find((day) => day.policyBreaches.length > 0);
  return {
    caption: "Engine forecast for checking. Event days, the lowest day, and the horizon.",
    floorCents: floor,
    floorLabel: `Floor ${usd(floor)}`,
    series: [
      {
        id: "conditional",
        label: "Conditional lane",
        dashed: false,
        points: toPoints((day) => day.conditionalClosingCents),
      },
      {
        id: "protected",
        label: "Protected lane",
        dashed: true,
        points: toPoints((day) => day.protectedClosingCents),
      },
    ],
    breachTitle: breach ? "A day breaks the floor" : null,
    breachBody: breach ? breach.policyBreaches.join(" ") : null,
  };
}

function sampleDays(days: DailyForecast[]): DailyForecast[] {
  if (days.length <= 12) return days;
  const picked = new Set<number>([0, days.length - 1]);
  let lowest = 0;
  days.forEach((day, index) => {
    if (day.events.length > 0 || day.policyBreaches.length > 0) picked.add(index);
    if (day.checkingClosingCents < days[lowest]!.checkingClosingCents) lowest = index;
  });
  picked.add(lowest);
  return [...picked].sort((left, right) => left - right).map((index) => days[index]!);
}

function accountCards(snapshot: WorkspaceSnapshot): AccountCardModel[] {
  const floor = snapshot.policies;
  return snapshot.accounts.slice(0, 4).map((account) => ({
    id: account.id,
    name: account.name,
    amountCents: displayBalance(account),
    caption: accountCaption(account, floor.checkingFloorCents, floor.savingsFloorCents),
    badge: "Fictional scenario",
  }));
}

function assetCards(snapshot: WorkspaceSnapshot): CapitalModel["assets"] {
  return snapshot.accounts.slice(0, 5).map((account) => ({
    id: account.id,
    name: account.name,
    amountCents: displayBalance(account),
    badge: account.kind === "property" ? "Not spendable" : "Fictional scenario",
    lines: [account.kind.replaceAll("_", " ")],
  }));
}

function obligationRows(snapshot: WorkspaceSnapshot): ObligationRowModel[] {
  const bills = snapshot.obligations.map((obligation) => ({
    id: obligation.id,
    eyebrow: obligation.type.replaceAll("_", " "),
    title: obligation.title,
    detail: formatShortDate(obligation.dueDate),
    amountCents: obligation.amountCents,
    signed: "out" as const,
    statusLabel: obligation.verified ? "Confirmed" : "Expected",
    tone: "neutral" as const,
  }));
  const income = snapshot.inflows.map((inflow) => ({
    id: inflow.id,
    eyebrow: "Inflow",
    title: inflow.title,
    detail: formatShortDate(inflow.expectedOn),
    amountCents: inflow.amountCents,
    signed: "in" as const,
    statusLabel: inflow.verified ? "Confirmed" : "Unconfirmed",
    tone: inflow.verified ? ("positive" as const) : ("risk" as const),
  }));
  return [...bills, ...income];
}

function taxDragCents(plan: FundingPlan): number | null {
  const sells = plan.actions.some(
    (action) => action.kind === "sell_security" || action.kind === "sell_crypto",
  );
  if (!sells) return null;
  return plan.costBreakdown.capital_gains_tax ?? 0;
}

function costNote(plan: FundingPlan): string {
  if (plan.estimatedCostCents === null) return "Not computed";
  if (taxDragCents(plan) === null) return "estimatedCostCents from the engine.";
  return "estimatedCostCents from the engine. Illustrative federal tax is included.";
}

function strategyColumns(plans: FundingPlan[], selectedId: string): StrategyColumnModel[] {
  const seen = new Set<string>();
  const columns: StrategyColumnModel[] = [];
  for (const plan of plans) {
    if (seen.has(plan.id)) continue;
    seen.add(plan.id);
    columns.push({
      id: plan.id,
      eyebrow: plan.id === selectedId ? "Chosen" : "Comparison",
      title: strategyTitle(plan.id),
      body: plan.riskFlags.slice(0, 3).join(" · ") || plan.status,
      tone: plan.id === selectedId ? "selected" : "plain",
      cost: {
        amountCents: plan.estimatedCostCents,
        source: "engine",
        note: costNote(plan),
      },
      taxDragCents: taxDragCents(plan),
    });
  }
  return columns;
}

function workRows(
  plan: FundingPlan,
  decision: LiveChrome["decision"],
  stale: boolean,
  invalidated: boolean,
): WorkRowModel[] {
  return plan.actions
    .filter((action) => action.kind !== "checking_cash")
    .map((action) =>
      workRow(
        action,
        workStatus(decision, stale, invalidated),
        workTone(decision, invalidated),
        invalidated,
      ),
    );
}

function workRow(
  action: FundingAction,
  statusLabel: string,
  tone: WorkRowModel["tone"],
  invalidated: boolean,
): WorkRowModel {
  return {
    id: invalidated ? `superseded-${action.id}` : action.id,
    code: action.kind,
    title: actionTitle(action),
    detail: `Initiate ${formatShortDate(action.effectiveOn)} · settles ${formatShortDate(action.expectedSettlementOn)}.`,
    amountCents: action.amountCents,
    statusLabel,
    tone,
    invalidated,
  };
}

function auditRow(event: AuditEvent, version: number): AuditRowModel {
  return {
    id: event.id,
    timeLabel: formatScenarioTime(event.timestamp),
    actor: event.actor,
    title: auditTitle(event, version),
    detail: auditDetail(event),
    allowed: event.allowed,
    reasonCode: event.reasonCode,
    badges: [event.allowed ? "Allowed" : "Denied", event.eventType.replaceAll("_", " ")],
  };
}

function auditTitle(event: AuditEvent, version: number): string {
  const command = stringField(event.delta, "command");
  if (event.allowed && command === "approve") return `Approved plan v${version}`;
  if (event.reasonCode === "NESSIE_NOT_CONFIGURED") return "Execution withheld · simulation only";
  if (event.reasonCode === "SCENARIO_INJECTED") return "Scenario injected";
  if (command) return `${command} recorded`;
  return event.eventType.replaceAll("_", " ");
}

function auditDetail(event: AuditEvent): string {
  if (event.reasonCode === "NESSIE_NOT_CONFIGURED") {
    return "Nessie is not configured. No sandbox transfer was sent. Work stays approved and is not posted.";
  }
  return event.reasonCode;
}

function decisionOf(bundle: PersonaBundle, chrome: LiveChrome): LiveChrome["decision"] {
  const work = openWork(bundle);
  if (work?.state === "APPROVED") return "approved";
  if (work?.state === "REJECTED" || work?.state === "CANCELLED") return "rejected";
  return chrome.decision;
}

function openWork(bundle: PersonaBundle) {
  const planId = bundle.plan.plan.id;
  return bundle.snapshot.workItems.find((item) => item.planId === planId);
}

function savingsCents(plan: FundingPlan): number {
  return plan.actions
    .filter((action) => action.kind === "savings_transfer")
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function safeSlot(plan: FundingPlan): MoneySlot {
  const amount = factCents(plan.explanationFacts, "safe_to_spend_cents");
  if (amount === null) {
    return engineSlot(
      null,
      "Safe to spend was not computed. Verified checking data is missing or the fact is absent.",
    );
  }
  return engineSlot(amount, "assessSafeToSpend on the protected lane.");
}

function factCents(facts: readonly string[], key: string): number | null {
  const row = facts.find((fact) => fact.startsWith(`${key}=`));
  if (!row) return null;
  const value = Number(row.slice(key.length + 1));
  return Number.isSafeInteger(value) ? value : null;
}

function lowestChecking(days: DailyForecast[]): number | null {
  const first = days[0];
  if (!first) return null;
  let lowest = first.checkingClosingCents;
  for (const day of days) {
    if (day.checkingClosingCents < lowest) lowest = day.checkingClosingCents;
  }
  return lowest;
}

function displayBalance(account: FinancialAccount): number {
  return (
    account.balanceCents ??
    account.marketValueCents ??
    account.currentBalanceCents ??
    account.availableCreditCents ??
    0
  );
}

function accountCaption(
  account: FinancialAccount,
  checkingFloor: number,
  savingsFloor: number,
): string {
  if (account.kind === "checking") return `Floor ${usd(checkingFloor)}`;
  if (account.kind === "savings") {
    return account.apy === undefined
      ? `Floor ${usd(savingsFloor)}`
      : `Floor ${usd(savingsFloor)} · ${formatAnnualRate(account.apy)} APY`;
  }
  if (account.kind === "credit_card")
    return "Statement balance is the obligation, not this current balance.";
  return "Visible. Not automatically spendable.";
}

function strategyTitle(id: string): string {
  if (id.includes("hybrid")) return "Hybrid";
  if (id.includes("existing-line-and-cash")) return "Cash and the existing line";
  if (id.includes("existing-line")) return "Existing securities line";
  if (id.includes("cash-crypto")) return "Cash, crypto, and a low-gain lot";
  if (id.includes("cash-and-tax") || id.includes("tax-lot")) return "Cash and a specific lot";
  if (id.includes("highest-tax")) return "Highest-tax lot";
  if (id.includes("early-card-pay")) return "Pay the card early";
  if (id.includes("checking-then-savings-protected")) return "Checking then savings, protected";
  if (id.includes("savings-then-checking")) return "Savings then checking";
  if (id.includes("checking-then-savings")) return "Checking then savings";
  return "Engine candidate";
}

function actionTitle(action: FundingAction): string {
  if (action.kind === "savings_transfer") return "Savings → Checking";
  if (action.kind === "sell_security") return "Specific lot sale";
  if (action.kind === "sell_crypto") return "Crypto sale";
  if (action.kind === "existing_credit_line") return "Existing securities line";
  return action.kind.replaceAll("_", " ");
}

function workStatus(
  decision: LiveChrome["decision"],
  stale: boolean,
  invalidated: boolean,
): string {
  if (invalidated) return "Invalidated";
  if (stale) return "Needs review";
  if (decision === "approved") return "Approved · simulation only";
  if (decision === "rejected") return "Rejected";
  return "Needs approval";
}

function workTone(decision: LiveChrome["decision"], invalidated: boolean): WorkRowModel["tone"] {
  if (invalidated || decision === "rejected") return "danger";
  if (decision === "approved") return "positive";
  return "risk";
}

function engineSlot(amountCents: number | null, note: string): MoneySlot {
  return { amountCents, source: "engine", note };
}

function stringField(delta: AuditEvent["delta"], key: string): string | null {
  const value = delta?.[key];
  return typeof value === "string" ? value : null;
}

function usd(amount: number): string {
  return formatUsd(cents(amount));
}
