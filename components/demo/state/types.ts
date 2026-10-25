/**
 * @module
 * Client-side demo state.
 *
 * This is the stand-in for Convex queries. Agent E can delete the reducer and
 * feed `buildDemoScreenModel` from `WorkspaceSnapshot` without changing panels.
 * The reducer never invents a dollar total.
 */
import type { AuditEvent, DemoPersonaId } from "@/lib/contracts";

/** In-page sections. They are not routes. */
export type DemoSection = "autopilot" | "capital" | "activity" | "ask";

/** Alex's local plan decision. `approved` is not `POSTED`. */
export type PlanDecision = "pending" | "approved" | "rejected";

/** Fields the presenter can change on Jordan without calling the engine. */
export interface JordanDemoState {
  marketDrop: boolean;
  /** Edited need, in cents. Starts as the oracle need. */
  amountCents: number;
  horizonDays: 60 | 180;
  repaymentMonths: number;
  keepFloors: boolean;
  /** True after the presenter edits an input. Costs stay unpublished. */
  inputsDirty: boolean;
}

/** Alex stress flags. Dollar consequences stay in the oracle. */
export interface AlexDemoState {
  payroll: "on_time" | "delayed";
  emergencyExpense: boolean;
  /** True for a few hundred milliseconds after the delay, for the trace animation. */
  replanPulse: boolean;
  approvalOpen: boolean;
  decision: PlanDecision;
}

/**
 * Everything the demo remembers between clicks.
 * `audit` is append-only inside a session. Reset replaces the array with a new
 * initial log. It does not splice a row out.
 */
/** Oracle values reset must restore. Edits never overwrite these. */
export interface CanonicalJordanInputs {
  jordanNeedCents: number;
  jordanHorizonDays: 60 | 180;
  jordanRepaymentMonths: number;
}

export interface DemoState {
  personaId: DemoPersonaId;
  section: DemoSection;
  snapshotVersion: number;
  /** Minutes after the scenario clock origin. The next audit row consumes one. */
  clockMinutes: number;
  stressMenuOpen: boolean;
  helpOpen: boolean;
  alex: AlexDemoState;
  jordan: JordanDemoState;
  /** Unedited Jordan inputs. Reset reads these, not the form. */
  canonicalJordan: CanonicalJordanInputs;
  audit: AuditEvent[];
  askPromptId: string | null;
}

/** Commands the panels dispatch. Payloads do not include money. */
export type DemoAction =
  | { type: "set-section"; section: DemoSection }
  | { type: "set-persona"; personaId: DemoPersonaId }
  | { type: "toggle-stress-menu" }
  | { type: "close-stress-menu" }
  | { type: "close-overlays" }
  | { type: "toggle-help" }
  | { type: "delay-payroll" }
  | { type: "finish-replan-pulse" }
  | { type: "unexpected-expense" }
  | { type: "reject-transfer" }
  | { type: "open-approval" }
  | { type: "close-approval" }
  | { type: "approve" }
  | { type: "reject-plan" }
  | { type: "reset" }
  | { type: "toggle-market-drop" }
  | {
      type: "edit-jordan";
      patch: Partial<
        Pick<JordanDemoState, "amountCents" | "horizonDays" | "repaymentMonths" | "keepFloors">
      >;
    }
  | { type: "ask"; promptId: string }
  | { type: "guardrail-ask"; message: string }
  | { type: "guardrail-holding"; holdingId: string; rule: "never_sell" | "avoid_selling" }
  | { type: "guardrail-save" }
  | { type: "guardrail-discard" }
  | { type: "guardrail-remove"; policyId: string };

/**
 * UI flags for the wired demo.
 * Dollar totals are not stored here. They come from the plan response.
 */
export interface LiveChrome {
  personaId: DemoPersonaId;
  section: DemoSection;
  stressMenuOpen: boolean;
  helpOpen: boolean;
  approvalOpen: boolean;
  replanPulse: boolean;
  /** True after the presenter delays payroll. The engine applies the eight days. */
  payrollDelayed: boolean;
  /** True while the delayed plan is still the pre-delay plan. The funding total stays unpublished. */
  replanning: boolean;
  /** One-line busy or failure note. Null when the screen is idle. */
  statusNote: string | null;
  emergency: boolean;
  decision: PlanDecision;
  jordan: JordanDemoState;
  askPromptId: string | null;
  /** True once `market_drop_25pct` has been recorded. The control can still turn off. */
  marketDropRecorded: boolean;
  /**
   * Unconfirmed restriction. Null after discard or save.
   * Absent on screens that have not opened the guardrail editor.
   */
  guardrailDraft?: {
    draftId: string;
    summary: string;
    instrumentKey: string;
    ruleLabel: string;
  } | null;
  /** One line after a save, a refusal, or a discard. Absent when nothing happened. */
  guardrailNotice?: string | null;
  /** `working` while a draft, save, or removal is in flight. Absent means idle. */
  guardrailPhase?: "idle" | "working" | "error";
  /** True while Ask is waiting on the assistant route. */
  askBusy?: boolean;
  /** Last assistant reply. Provenance is `fixture` or `live`. The answer is not a plan. */
  assistant: {
    promptId: string;
    provenance: "live" | "fixture";
    modelStatus: "completed" | "unavailable" | "timed_out";
    answer: string;
    evidence: string[];
    fallbackReason?: string;
  } | null;
}

/** Numbers the initial state needs from the Jordan oracle. Not Alex funding totals. */
export interface DemoSeedContext {
  jordanNeedCents: number;
  jordanHorizonDays: 60 | 180;
  jordanRepaymentMonths: number;
}
