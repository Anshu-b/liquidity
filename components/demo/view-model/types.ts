/**
 * @module
 * Screen model for every demo panel.
 *
 * Integration seam: panels render this type and nothing else. They do not read
 * seeds, oracles, or the reducer. `buildDemoScreenModel` fills it from
 * fixtures. Agent E replaces that function with one that maps
 * `WorkspaceSnapshot` and `CreatePlanResponse` onto the same fields.
 *
 * A money slot with `amountCents: null` is unpublished. Components say so.
 * They do not substitute a designer estimate.
 */
import type { DemoPersonaId, ProviderHealth, StrategyComparison } from "@/lib/contracts";
import type { DemoSection } from "@/components/demo/state/types";

/** Where a published cent figure came from. */
export type MoneySource = "fixture-oracle" | "fixture-arithmetic" | "engine";

/**
 * One dollar figure the UI is allowed to show.
 * `null` means nobody has computed it yet.
 */
export interface MoneySlot {
  /** Integer cents. `null` means unpublished. */
  amountCents: number | null;
  source: MoneySource;
  /** Caption, or the reason the figure is missing. */
  note: string;
}

export interface AccountCardModel {
  id: string;
  name: string;
  amountCents: number;
  caption: string;
  badge: string;
}

export interface ForecastPointModel {
  date: string;
  dateLabel: string;
  checkingCents: number;
  label: string;
}

export interface ForecastSeriesModel {
  id: string;
  label: string;
  dashed: boolean;
  points: ForecastPointModel[];
}

export interface ForecastModel {
  caption: string;
  floorCents: number;
  floorLabel: string;
  series: ForecastSeriesModel[];
  breachTitle: string | null;
  breachBody: string | null;
}

export interface ObligationRowModel {
  id: string;
  eyebrow: string;
  title: string;
  detail: string;
  amountCents: number;
  signed: "out" | "in";
  statusLabel: string;
  tone: "positive" | "risk" | "neutral";
}

export interface WorkRowModel {
  id: string;
  code: string;
  title: string;
  detail: string;
  amountCents: number;
  statusLabel: string;
  tone: "positive" | "risk" | "neutral" | "danger";
  invalidated: boolean;
}

export interface StrategyColumnModel {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tone: "selected" | "plain" | "excluded";
  cost: MoneySlot;
  /**
   * Illustrative federal tax already inside `cost` when the plan sells.
   * Null when the plan does not sell. Zero is a computed tax of $0, not a gap.
   */
  taxDragCents: number | null;
}

export interface BannerModel {
  tone: "risk" | "positive" | "neutral";
  title: string;
  body: string;
  before: MoneySlot | null;
  after: MoneySlot | null;
}

export interface SafeToSpendModel {
  /** Always null until Agent A publishes a protected-lane figure. */
  amount: MoneySlot;
  detail: string;
}

export interface RecommendationModel {
  title: string;
  body: string;
  checks: string[];
  approveLabel: string;
  approveDisabled: boolean;
  disabledReason: string | null;
  /** True after the person approves. Execution is still withheld. */
  approved: boolean;
}

export interface AutopilotModel {
  kicker: string;
  heading: string;
  lede: string;
  planLabel: string;
  net: MoneySlot;
  banner: BannerModel | null;
  accounts: AccountCardModel[];
  forecast: ForecastModel;
  safeToSpend: SafeToSpendModel;
  obligations: ObligationRowModel[];
  obligationsTotal: MoneySlot;
  works: WorkRowModel[];
  horizon: { label: string; amount: MoneySlot; detail: string }[];
  strategies: StrategyColumnModel[];
  recommendation: RecommendationModel;
  creao: {
    pending: boolean;
    title: string;
    body: string;
    /** Badge text. Omitted on the fixture screen, which keeps the not-configured label. */
    badge?: string;
    provenance?: "live" | "fixture";
    failureCause?: string;
    comparison?: string;
    proposal?: string;
    evidence?: string[];
    nextQuestion?: string;
    proposedCandidateId?: string;
    /** Id to show. An engine id is not `proposedCandidateId`. */
    recommendedCandidateId?: string;
    /** `creao` is CREAO's id. `engine` is the app default. */
    recommendationSource?: "engine" | "creao";
    warnings?: string[];
  };
  replanPulse: boolean;
  /** Engine comparison. Absent on the fixture screen. */
  explanation?: StrategyComparison;
  /** Lets the panel ask Claude to rephrase facts. Absent when no plan is loaded. */
  explainContext?: { snapshotVersion: number; planId: string };
}

export interface AssetCardModel {
  id: string;
  name: string;
  amountCents: number;
  badge: string;
  lines: string[];
}

export interface ComparisonRowModel {
  id: string;
  strategy: string;
  cost: MoneySlot;
  /**
   * Illustrative federal tax already inside `cost` when the plan sells.
   * Null when the plan does not sell.
   */
  taxDragCents: number | null;
  risk: string;
  status: string;
  excluded: boolean;
}

export interface StressModel {
  active: boolean;
  illustrative: true;
  note: string;
  securitiesBefore: number;
  securitiesAfter: number;
  ltvBeforeLabel: string;
  ltvAfterLabel: string;
  borrowingBefore: number;
  borrowingAfter: number;
  headroomAfter: number;
  thresholdLabel: string;
  rankNote: string;
}

export interface CapitalModel {
  heading: string;
  asOfLabel: string;
  assets: AssetCardModel[];
  amountCents: number;
  horizonDays: 60 | 180;
  repaymentMonths: number;
  keepFloors: boolean;
  inputsDirty: boolean;
  dirtyNote: string;
  recommendedLabel: string;
  strategies: StrategyColumnModel[];
  comparison: ComparisonRowModel[];
  helocLabel: string;
  /** Protected-lane figure from `assessSafeToSpend`. Null when the engine did not publish one. */
  safeToSpend: MoneySlot;
  valuation: { method: string; date: string } | null;
  stress: StressModel;
  askPromptId: string;
  /** Present on the live Capital Studio. The fixture fallback omits it. */
  guardrails?: GuardrailModel;
  /** Engine comparison for the funding candidates. Absent on the fixture screen. */
  explanation?: StrategyComparison;
  explainContext?: { snapshotVersion: number; planId: string };
}

/** One confirmed restriction, already scoped to this session. */
export interface GuardrailPolicyModel {
  id: string;
  instrumentKey: string;
  ruleLabel: string;
  scopeLabel: string;
  detail: string;
}

/** A holding the person can protect. The symbol comes from the snapshot. */
export interface GuardrailHoldingModel {
  holdingId: string;
  symbol: string;
  instrumentKey: string;
  units: string;
  accountName: string;
  restrictionLabel: string;
}

/** A draft that is not saved until Save restriction. */
export interface GuardrailDraftModel {
  draftId: string;
  summary: string;
  instrumentKey: string;
  ruleLabel: string;
}

/** Portfolio guardrail panel. Dollars are not stored here. */
export interface GuardrailModel {
  policies: GuardrailPolicyModel[];
  holdings: GuardrailHoldingModel[];
  draft: GuardrailDraftModel | null;
  notice: string | null;
  /** `working` disables the controls. `error` marks the notice as an alert. */
  phase: "idle" | "working" | "error";
}

export interface AuditRowModel {
  id: string;
  timeLabel: string;
  actor: string;
  title: string;
  detail: string;
  allowed: boolean;
  reasonCode: string;
  badges: string[];
}

export interface BalanceDiffModel {
  label: string;
  beforeCents: number;
  afterCents: number;
}

export interface ActivityModel {
  rows: AuditRowModel[];
  diff: BalanceDiffModel[];
  diffNote: string;
  proof: { label: string; value: string }[];
  baselines: {
    id: string;
    title: string;
    detail: string;
    tone: "positive" | "danger" | "neutral";
  }[];
}

export interface AskPromptModel {
  id: string;
  label: string;
}

export interface AskModel {
  prompts: AskPromptModel[];
  selectedId: string | null;
  answerTitle: string | null;
  answerBody: string | null;
  evidence: string[];
  disclaimer: string;
  /** Draft from the assistant. Absent when the sentence was not a restriction. */
  policyDraft?: GuardrailDraftModel | null;
  notice?: string | null;
  /** True while an assistant request is in flight. The answer is not ready. */
  thinking: boolean;
}

export interface ApprovalCheckModel {
  id: string;
  label: string;
  passed: boolean;
}

export interface ApprovalModel {
  open: boolean;
  title: string;
  total: MoneySlot;
  summary: string;
  rows: { id: string; title: string; detail: string; amountCents: number; statusLabel: string }[];
  checks: ApprovalCheckModel[];
  disabled: boolean;
  disabledReason: string | null;
  executionLabel: string;
  idempotencyKey: string;
}

export interface DemoScreenModel {
  /** Honest source line. Stays on screen. */
  sourceLabel: string;
  personaId: DemoPersonaId;
  displayName: string;
  scenarioLabel: string;
  asOfLabel: string;
  horizonLabel: string;
  fictional: true;
  snapshotVersion: number;
  /** When true, Activity polls `GET /api/activity`. The fixture screen omits it. */
  activityFeed?: boolean;
  section: DemoSection;
  providers: ProviderHealth[];
  navCounts: { autopilot: number; capital: number; activity: number; ask: number };
  autopilot: AutopilotModel;
  capital: CapitalModel;
  activity: ActivityModel;
  ask: AskModel;
  approval: ApprovalModel;
  stressMenuOpen: boolean;
  helpOpen: boolean;
  emergencyActive: boolean;
  emergencyNote: string | null;
  /** Busy or failure line. Null when nothing is in flight. */
  statusNote: string | null;
  /** Presenter controls. The dollar in the expense row is the plan's named input. */
  stressItems: {
    id: string;
    label: string;
    detail: string;
    action: "delay-payroll" | "unexpected-expense" | "reject-transfer" | "reset";
  }[];
}
