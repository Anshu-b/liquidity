/**
 * @module
 * Demo reducer.
 *
 * Transitions that would be Convex mutations later are explicit cases here.
 * Approving records the user edge and then withholds execution, because Nessie
 * is not configured. The work item is not marked posted.
 */
import type { AuditEvent, DemoPersonaId } from "@/lib/contracts";
import {
  ALEX_PLAN_V1_ID,
  ALEX_PLAN_V2_ID,
  FIXTURE_SESSION_ID,
  fixtureFingerprint,
  scenarioTimestamp,
} from "@/components/demo/view-model/ids";
import type { DemoAction, DemoSeedContext, DemoState } from "@/components/demo/state/types";

interface AuditDraft {
  id: string;
  actor: AuditEvent["actor"];
  eventType: string;
  allowed: boolean;
  reasonCode: string;
  title: string;
  detail: string;
  workItemId?: string;
  evidenceRefs?: string[];
  beforeHash?: string;
  afterHash?: string;
}

/**
 * Builds the on-time Alex session, before any stress event.
 *
 * @param seed - Jordan's published need and horizon, so the form is not a magic number.
 * @returns A state whose audit log already contains session start and plan v1.
 * Side effects: none.
 */
export function createInitialDemoState(seed: DemoSeedContext): DemoState {
  const canonicalJordan = {
    jordanNeedCents: seed.jordanNeedCents,
    jordanHorizonDays: seed.jordanHorizonDays,
    jordanRepaymentMonths: seed.jordanRepaymentMonths,
  };
  const base: DemoState = {
    personaId: "alex",
    section: "autopilot",
    snapshotVersion: 1,
    clockMinutes: 0,
    stressMenuOpen: false,
    helpOpen: false,
    alex: {
      payroll: "on_time",
      emergencyExpense: false,
      replanPulse: false,
      approvalOpen: false,
      decision: "pending",
    },
    jordan: {
      marketDrop: false,
      amountCents: seed.jordanNeedCents,
      horizonDays: seed.jordanHorizonDays,
      repaymentMonths: seed.jordanRepaymentMonths,
      keepFloors: true,
      inputsDirty: false,
    },
    canonicalJordan,
    audit: [],
    askPromptId: null,
  };
  return appendAll(base, [
    {
      id: "audit-session-created",
      actor: "system",
      eventType: "session_created",
      allowed: true,
      reasonCode: "FIXTURE_SESSION",
      title: "Session created · persona alex",
      detail:
        "Local fixture session. No cookie was issued and no Convex row was written. Balances are the committed seed.",
      evidenceRefs: [FIXTURE_SESSION_ID, "alex"],
    },
    {
      id: "audit-plan-v1",
      actor: "system",
      eventType: "plan_computed",
      allowed: true,
      reasonCode: "FIXTURE_ORACLE",
      title: "Plan v1 computed · conditional on payroll Oct 30",
      detail:
        "Funding identity is the on-time oracle. The finance engine has not run. Safe-to-spend is not published.",
      evidenceRefs: [ALEX_PLAN_V1_ID],
      afterHash: fixtureFingerprint([ALEX_PLAN_V1_ID, "on-time"]),
    },
  ]);
}

/**
 * Applies one presenter command.
 *
 * @param state - Current demo state.
 * @param action - Command from a control or a keyboard shortcut.
 * @returns The next state. Unknown commands are not representable.
 * Side effects: none.
 */
export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case "set-section":
      return { ...state, section: action.section, stressMenuOpen: false };
    case "set-persona":
      return setPersona(state, action.personaId);
    case "toggle-stress-menu":
      return { ...state, stressMenuOpen: !state.stressMenuOpen, helpOpen: false };
    case "close-stress-menu":
      return { ...state, stressMenuOpen: false };
    case "close-overlays":
      return {
        ...state,
        stressMenuOpen: false,
        helpOpen: false,
        alex: { ...state.alex, approvalOpen: false },
      };
    case "toggle-help":
      return { ...state, helpOpen: !state.helpOpen, stressMenuOpen: false };
    case "delay-payroll":
      return delayPayroll(state);
    case "finish-replan-pulse":
      return { ...state, alex: { ...state.alex, replanPulse: false } };
    case "unexpected-expense":
      return unexpectedExpense(state);
    case "reject-transfer":
      return rejectTransfer(state);
    case "open-approval":
      return { ...state, alex: { ...state.alex, approvalOpen: true }, stressMenuOpen: false };
    case "close-approval":
      return { ...state, alex: { ...state.alex, approvalOpen: false } };
    case "approve":
      return approve(state);
    case "reject-plan":
      return rejectPlan(state);
    case "reset":
      return reset(state);
    case "toggle-market-drop":
      return toggleMarketDrop(state);
    case "edit-jordan":
      return editJordan(state, action.patch);
    case "ask":
      return { ...state, section: "ask", askPromptId: action.promptId, stressMenuOpen: false };
    default:
      return state;
  }
}

function setPersona(state: DemoState, personaId: DemoPersonaId): DemoState {
  return {
    ...state,
    personaId,
    section: personaId === "jordan" ? "capital" : "autopilot",
    stressMenuOpen: false,
    alex: { ...state.alex, approvalOpen: false },
  };
}

function delayPayroll(state: DemoState): DemoState {
  if (state.alex.payroll === "delayed") {
    return { ...state, personaId: "alex", section: "autopilot", stressMenuOpen: false };
  }
  const beforeHash = fixtureFingerprint([ALEX_PLAN_V1_ID, "on-time"]);
  const afterHash = fixtureFingerprint([ALEX_PLAN_V2_ID, "payroll-delayed"]);
  const next: DemoState = {
    ...state,
    personaId: "alex",
    section: "autopilot",
    stressMenuOpen: false,
    snapshotVersion: state.snapshotVersion + 1,
    alex: {
      ...state.alex,
      payroll: "delayed",
      replanPulse: true,
      approvalOpen: false,
      decision: "pending",
    },
  };
  return appendAll(next, [
    {
      id: `audit-delay-${next.snapshotVersion}`,
      actor: "user",
      eventType: "scenario_injected",
      allowed: true,
      reasonCode: "PAYROLL_DELAYED",
      title: "Scenario injected · payroll delayed 8 days",
      detail:
        "October 30 paycheck moves to November 7, after the November 5 statement. This is a local fixture event, not POST /api/scenarios.",
      evidenceRefs: ["payroll_delayed", "alex-payroll-oct"],
      beforeHash,
    },
    {
      id: `audit-invalidate-${next.snapshotVersion}`,
      actor: "system",
      eventType: "plan_invalidated",
      allowed: true,
      reasonCode: "FORECAST_HASH_CHANGED",
      title: "Plan v1 invalidated · depends on unavailable inflow",
      detail:
        "The on-time plan counted payroll that the delayed scenario removes. It cannot be approved.",
      evidenceRefs: [ALEX_PLAN_V1_ID],
      beforeHash,
      afterHash,
    },
    {
      id: `audit-propose-${next.snapshotVersion}`,
      actor: "system",
      eventType: "plan_proposed",
      allowed: true,
      reasonCode: "FIXTURE_ORACLE",
      title: "Proposed plan v2 · savings funding is the delayed oracle",
      detail:
        "The delayed identity is the published oracle. It is not an optimizer run. It still needs approval.",
      evidenceRefs: [ALEX_PLAN_V2_ID],
      afterHash,
    },
    {
      id: `audit-creao-${next.snapshotVersion}`,
      actor: "system",
      eventType: "recovery_not_sent",
      allowed: false,
      reasonCode: "CREAO_NOT_CONFIGURED",
      title: "CREAO investigating · not configured",
      detail:
        "A recovery chip is pending so the path is visible. No CREAO request was sent, and there is no run id. This is not a completed agent run.",
      evidenceRefs: [ALEX_PLAN_V2_ID],
    },
  ]);
}

function unexpectedExpense(state: DemoState): DemoState {
  if (state.alex.emergencyExpense) {
    return { ...state, personaId: "alex", section: "autopilot", stressMenuOpen: false };
  }
  const next: DemoState = {
    ...state,
    personaId: "alex",
    section: "autopilot",
    stressMenuOpen: false,
    snapshotVersion: state.snapshotVersion + 1,
    alex: {
      ...state.alex,
      emergencyExpense: true,
      approvalOpen: false,
      decision: "pending",
    },
  };
  return appendAll(next, [
    {
      id: `audit-expense-${next.snapshotVersion}`,
      actor: "user",
      eventType: "scenario_injected",
      allowed: true,
      reasonCode: "EMERGENCY_EXPENSE",
      title: "Scenario injected · unexpected expense",
      detail:
        "The control's amount is the plan's $1,200 stress input. The oracle does not publish a new funding total, so the plan needs review and approval is blocked.",
      evidenceRefs: ["emergency_expense"],
    },
  ]);
}

function rejectTransfer(state: DemoState): DemoState {
  if (state.alex.decision === "approved") {
    const next: DemoState = {
      ...state,
      personaId: "alex",
      section: "autopilot",
      stressMenuOpen: false,
      snapshotVersion: state.snapshotVersion + 1,
    };
    return appendAll(next, [
      {
        id: `audit-reject-transfer-${next.snapshotVersion}`,
        actor: "user",
        eventType: "transfer_refused",
        allowed: false,
        reasonCode: "TRANSFER_REJECTED",
        title: "Further transfer refused",
        detail:
          "The approved work was not posted. A second movement was refused. No sandbox call was made.",
        evidenceRefs: [planId(next)],
      },
    ]);
  }
  return rejectPlan(state, "TRANSFER_REJECTED", "Reject transfer · current proposal refused");
}

function rejectPlan(
  state: DemoState,
  reasonCode = "USER_REJECTED",
  title = "Plan rejected",
): DemoState {
  if (state.alex.decision === "rejected") {
    return { ...state, stressMenuOpen: false, alex: { ...state.alex, approvalOpen: false } };
  }
  const next: DemoState = {
    ...state,
    personaId: "alex",
    section: state.section === "capital" ? "autopilot" : state.section,
    stressMenuOpen: false,
    snapshotVersion: state.snapshotVersion + 1,
    alex: { ...state.alex, decision: "rejected", approvalOpen: false },
  };
  return appendAll(next, [
    {
      id: `audit-reject-${next.snapshotVersion}`,
      actor: "user",
      eventType: "work_rejected",
      allowed: true,
      reasonCode,
      title,
      detail: "The user refused the proposal. No transfer was simulated and nothing was posted.",
      evidenceRefs: [planId(next)],
    },
  ]);
}

function approve(state: DemoState): DemoState {
  if (state.alex.decision !== "pending" || state.alex.emergencyExpense) {
    return state;
  }
  const next: DemoState = {
    ...state,
    snapshotVersion: state.snapshotVersion + 1,
    alex: { ...state.alex, decision: "approved", approvalOpen: false },
  };
  const plan = planId(next);
  return appendAll(next, [
    {
      id: `audit-approve-${next.snapshotVersion}`,
      actor: "user",
      eventType: "work_approved",
      allowed: true,
      reasonCode: "USER_APPROVED",
      title: `Approved ${planLabel(next)}`,
      detail: "The user approved this fixture plan. Approval is not execution.",
      workItemId: "alex-wi-early-top-up",
      evidenceRefs: [plan, FIXTURE_SESSION_ID],
    },
    {
      id: `audit-withheld-${next.snapshotVersion}`,
      actor: "gateway",
      eventType: "execution_withheld",
      allowed: false,
      reasonCode: "NESSIE_NOT_CONFIGURED",
      title: "Execution withheld · simulation only",
      detail:
        "Nessie is not configured. No sandbox transfer was sent. Work stays approved and is not posted. A simulated ledger line is labeled simulation only.",
      evidenceRefs: [plan],
    },
  ]);
}

function reset(state: DemoState): DemoState {
  const fresh = createInitialDemoState(state.canonicalJordan);
  const next: DemoState = {
    ...fresh,
    snapshotVersion: state.snapshotVersion + 1,
    personaId: state.personaId,
    section: state.personaId === "jordan" ? "capital" : "autopilot",
  };
  return appendAll(next, [
    {
      id: `audit-reset-${state.snapshotVersion + 1}`,
      actor: "user",
      eventType: "profile_reset",
      allowed: true,
      reasonCode: "RESET",
      title: "Profile reset · canonical fixture restored",
      detail:
        "Local reset. Snapshot version increased. Prior audit rows belong to the replaced session and are not edited.",
      evidenceRefs: [FIXTURE_SESSION_ID],
    },
  ]);
}

function toggleMarketDrop(state: DemoState): DemoState {
  const enabled = !state.jordan.marketDrop;
  const next: DemoState = {
    ...state,
    personaId: "jordan",
    section: "capital",
    snapshotVersion: state.snapshotVersion + 1,
    jordan: { ...state.jordan, marketDrop: enabled },
  };
  return appendAll(next, [
    {
      id: `audit-stress-${next.snapshotVersion}`,
      actor: "user",
      eventType: "market_stress",
      allowed: true,
      reasonCode: enabled ? "MARKET_DROP_ON" : "MARKET_DROP_OFF",
      title: enabled ? "Illustrative 25% market drop on" : "Illustrative 25% market drop off",
      detail:
        "Scales the oracle market values by the published 25% stress. Borrowing capacity is fixture arithmetic, not an engine valuation and not a live quote.",
      evidenceRefs: ["market_drop_25pct"],
    },
  ]);
}

function editJordan(
  state: DemoState,
  patch: Partial<
    Pick<DemoState["jordan"], "amountCents" | "horizonDays" | "repaymentMonths" | "keepFloors">
  >,
): DemoState {
  return {
    ...state,
    jordan: { ...state.jordan, ...patch, inputsDirty: true },
  };
}

function planId(state: DemoState): string {
  return state.alex.payroll === "delayed" ? ALEX_PLAN_V2_ID : ALEX_PLAN_V1_ID;
}

function planLabel(state: DemoState): string {
  return state.alex.payroll === "delayed" ? "plan v2" : "plan v1";
}

function appendAll(state: DemoState, drafts: readonly AuditDraft[]): DemoState {
  return drafts.reduce((current, draft) => append(current, draft), state);
}

function append(state: DemoState, draft: AuditDraft): DemoState {
  const event: AuditEvent = {
    id: draft.id,
    sessionId: FIXTURE_SESSION_ID,
    timestamp: scenarioTimestamp(state.clockMinutes),
    actor: draft.actor,
    eventType: draft.eventType,
    allowed: draft.allowed,
    reasonCode: draft.reasonCode,
    evidenceRefs: draft.evidenceRefs ?? [],
    delta: { title: draft.title, detail: draft.detail },
    ...(draft.workItemId ? { workItemId: draft.workItemId } : {}),
    ...(draft.beforeHash ? { beforeHash: draft.beforeHash } : {}),
    ...(draft.afterHash ? { afterHash: draft.afterHash } : {}),
  };
  return {
    ...state,
    clockMinutes: state.clockMinutes + 1,
    audit: [event, ...state.audit],
  };
}
