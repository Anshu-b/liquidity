/**
 * @module
 * Presentation rules for the Jeronimo demo.
 *
 * Dollars on screen come from the engine response or from the scenario inputs
 * below. This module does not price a plan, approve one, or invent a candidate.
 * Cents are integers. A market shock is a decimal drop (`0.2` = 20%).
 * Paycheck dates are `YYYY-MM-DD`.
 *
 * The analysis body matches `FundingAnalysis` (`status`, candidates, policies).
 * `requestId` stays on the HTTP wrapper. This module does not declare that schema.
 */
import { cents, formatUsd } from "@/lib/contracts";
import {
  fundingAnalysisSchema,
  type FundingAnalysis,
  type FundingAnalysisCandidate,
} from "@/lib/contracts/fundingAnalysis";
import { JERONIMO_PURCHASE_CENTS, jeronimoPersona } from "@/lib/demo/jeronimo/fixture";
import {
  decisionHeadline,
  INFEASIBLE_HEADLINE as INFEASIBLE_COPY,
} from "@/components/demo/decision/planCopy";
import { formatScenarioDate } from "@/components/jeronimo/motion/format";
import {
  candidateTitle,
  plainPolicyLabel,
  plainSentence,
  plainSentences,
  plainTicker,
} from "@/components/jeronimo/state/plainCopy";

/** Shown when analysis `status` is `infeasible`. */
export const INFEASIBLE_HEADLINE = INFEASIBLE_COPY;

/** Ordered golden-demo stages. Presentation mode walks this list. */
export const STAGES = ["problem", "analyze", "reveal", "stress", "explain"] as const;

/** One stage in the golden demo. */
export type StageId = (typeof STAGES)[number];

/** Visible names. These are the stage rail, not engine statuses. */
export const STAGE_LABEL: Record<StageId, string> = {
  problem: "Problem",
  analyze: "Analyze",
  reveal: "Reveal",
  stress: "Stress test",
  explain: "Explain",
};

/**
 * Scenario inputs for the opening contrast.
 * Balances come from `jeronimoPersona`, in cents. They are not an optimizer result.
 */
const checking = jeronimoPersona.accounts.find((account) => account.id === "jeronimo-checking");
const savings = jeronimoPersona.accounts.find((account) => account.id === "jeronimo-savings");
const brokerage = jeronimoPersona.accounts.find((account) => account.id === "jeronimo-brokerage");

export const SITUATION = {
  checkingCents: checking?.balanceCents ?? 0,
  savingsCents: savings?.balanceCents ?? 0,
  portfolioCents: brokerage?.marketValueCents ?? 0,
  purchaseCents: JERONIMO_PURCHASE_CENTS,
  protectedSymbol: "NVDA",
} as const;

/**
 * Twist-control defaults, in cents and scenario dates.
 * `marketShock` is a decimal decline. `0` means prices stay at the fixture marks.
 * `protectNvda` starts on because the story's NVIDIA holding is protected.
 */
export const DEFAULT_TWIST: TwistInput = {
  purchaseAmountCents: SITUATION.purchaseCents,
  paycheckDate: jeronimoPersona.inflows[0]?.expectedOn ?? "2026-11-13",
  protectNvda: true,
  marketShock: 0,
  reserveFloorCents: jeronimoPersona.policy.checkingFloorCents,
};

/** Knobs that each trigger `POST /api/jeronimo/analyze`. */
export interface TwistInput {
  /** Purchase size in integer cents. */
  purchaseAmountCents: number;
  /** Expected paycheck date, `YYYY-MM-DD`. */
  paycheckDate: string;
  /** When true, the request asks the engine to keep NVIDIA out of sales. */
  protectNvda: boolean;
  /** Decimal market decline applied by the engine. `0.1` is 10%. */
  marketShock: number;
  /** Checking reserve floor in integer cents. */
  reserveFloorCents: number;
}

/** One engine candidate, already filtered to a distinct row. */
export interface CandidateView {
  id: string;
  label: string;
  recommended: boolean;
  feasible: boolean;
  /** Modeled cash cost in cents, or null when the engine withheld it. */
  costCents: number | null;
  summary: string | null;
}

/** A recorded agent state. Unknown statuses are dropped, not relabeled as complete. */
export interface AgentView {
  name: string;
  status: "pending" | "complete" | "not_configured" | "failed";
  detail: string | null;
}

/**
 * What the decision screen is allowed to say about one analysis response.
 * `raw` is the untouched payload for the developer drawer.
 */
export interface RecommendationView {
  requestId: string;
  planStatus: string;
  infeasible: boolean;
  reason: string | null;
  nextSteps: string[];
  why: string | null;
  checkoutMethod: string | null;
  checkoutDetail: string | null;
  fundingSource: string | null;
  /** Short date such as `Nov 18`, or null when the analysis did not publish one. */
  fundingWhen: string | null;
  /** What `fundingWhen` means. `Statement due` is the card statement, not the first sale. */
  fundingWhenLabel: string;
  costCents: number | null;
  risk: string | null;
  approvalRequired: boolean | null;
  candidates: CandidateView[];
  constraints: string[];
  agents: AgentView[];
  provenance: string | null;
  /** Parsed analysis. Developer details may show it. Consumer copy does not read `debug`. */
  raw: FundingAnalysis;
}

/** Previous recommendation against the one just applied. */
export interface PlanChange {
  /** `strong` when the chosen plan or its feasibility changed. */
  emphasis: "subtle" | "strong";
  lines: { label: string; previous: string; next: string }[];
}

/** Result of matching a response to the request that is still current. */
export type ApplyResult =
  | { status: "dropped"; reason: "stale" | "aborted" | "unreadable" }
  | { status: "applied"; view: RecommendationView };

/**
 * Formats integer cents as dollars, dropping a trailing `.00`.
 *
 * @param amountCents - Integer cents. Non-integers are not rounded.
 * @returns A dollar string, or `Not computed` when the value is not a safe integer.
 * Side effects: none.
 */
export function plainDollars(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "Not computed";
  const text = formatUsd(cents(amountCents));
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}

/**
 * Opening headline. The dollars are the situation inputs, not a funding result.
 *
 * @param portfolioCents - Invested balance in cents.
 * @param purchaseCents - Proposed purchase in cents.
 * @returns The problem sentence.
 * Side effects: none.
 */
export function problemHeadline(portfolioCents: number, purchaseCents: number): string {
  return `Jeronimo has ${plainDollars(portfolioCents)} invested. So why can't he comfortably cover a ${plainDollars(purchaseCents)} group dinner?`;
}

/**
 * Checking as a percent of the invested balance, to one decimal.
 *
 * @param checkingCents - Checking balance in cents.
 * @param portfolioCents - Invested balance in cents.
 * @returns A percent from 0 to 100. `0` when the portfolio is not positive.
 * Side effects: none.
 */
export function checkingSharePercent(checkingCents: number, portfolioCents: number): number {
  if (portfolioCents <= 0) return 0;
  return Math.round((checkingCents / portfolioCents) * 1000) / 10;
}

/**
 * Next stage in presentation order.
 *
 * @param stage - Current stage.
 * @returns The following stage, or `explain` when already there.
 * Side effects: none.
 */
/**
 * Whether entering Stress should ask the engine to sell NVIDIA.
 *
 * The stress stage is the demo's twist: the never-sell rule starts on, and
 * opening Stress turns it off so the engine can price that sale. It does not
 * change a balance by itself.
 *
 * @param stage - The stage being opened.
 * @param protectNvda - True when the current request still blocks NVIDIA.
 * @param hasAnalysis - True when a plan is already on screen. The first visit
 *   to Stress before any analysis does not fire a second request.
 * @returns True when the shell should rerun with NVIDIA sellable.
 * Side effects: none.
 */
export function stressTurnsOffNvdaProtection(
  stage: StageId,
  protectNvda: boolean,
  hasAnalysis: boolean,
): boolean {
  return stage === "stress" && protectNvda && hasAnalysis;
}

export function nextStage(stage: StageId): StageId {
  const index = STAGES.indexOf(stage);
  return STAGES[Math.min(STAGES.length - 1, index + 1)] ?? "explain";
}

/**
 * Previous stage in presentation order.
 *
 * @param stage - Current stage.
 * @returns The previous stage, or `problem` when already there.
 * Side effects: none.
 */
export function previousStage(stage: StageId): StageId {
  const index = STAGES.indexOf(stage);
  return STAGES[Math.max(0, index - 1)] ?? "problem";
}

/**
 * Restores the opening stage and the fixture twist defaults.
 *
 * @returns A new twist object and the problem stage. Analysis is cleared by the caller.
 * Side effects: none.
 */
export function resetTwist(): TwistInput {
  return { ...DEFAULT_TWIST };
}

/**
 * Entrance duration for the problem bars.
 *
 * @param reduced - True when `prefers-reduced-motion: reduce` matches.
 * @returns Milliseconds. `0` skips the transition.
 * Side effects: none.
 */
export function entranceMs(reduced: boolean): number {
  return reduced ? 0 : 700;
}

/**
 * Whether a response may replace the one on screen.
 *
 * A body that echoes a different `requestId` is stale even if this call was not aborted.
 * A body that omits `requestId` is applied only when this call is still the latest and was not aborted.
 *
 * @param input - Abort flag, the id this call sent, the id of the newest call, and the body's id.
 * @returns True when the screen should use the body.
 * Side effects: none.
 */
export function shouldApplyResponse(input: {
  aborted: boolean;
  callRequestId: string;
  latestRequestId: string;
  bodyRequestId: string | null;
}): boolean {
  if (input.aborted) return false;
  if (input.callRequestId !== input.latestRequestId) return false;
  if (input.bodyRequestId !== null && input.bodyRequestId !== input.callRequestId) return false;
  return true;
}

/**
 * Parses an analysis payload into the decision view.
 *
 * `status` on `FundingAnalysis` is the source of truth. Engine `ready` maps to
 * `feasible`, and engine `conditional` maps to `needs_approval`, matching the
 * analysis contract. A contradictory `feasible` flag does not override `status`.
 * Infeasible analyses clear the recommended flag so the screen cannot celebrate them.
 * A body with no status and no candidates returns null.
 *
 * @param body - JSON from `POST /api/jeronimo/analyze`. `requestId` may wrap `analysis`.
 * @param requestId - The id this call sent, used when the body omits one.
 * @returns The view, or null when the body is not an analysis.
 * Side effects: none.
 */
export function parseRecommendation(body: unknown, requestId: string): RecommendationView | null {
  const parsed = readFundingAnalysis(body);
  if (!parsed) return null;
  return viewFromAnalysis(parsed.analysis, parsed.requestId ?? requestId, body);
}

/**
 * Applies a response only when it is still current and readable.
 *
 * @param input - Abort state, request ids, and the JSON body.
 * @returns `applied` with a view, or `dropped` with a reason. Infeasible plans are applied, not dropped.
 * Side effects: none.
 */
export function applyAnalysisResult(input: {
  aborted: boolean;
  callRequestId: string;
  latestRequestId: string;
  body: unknown;
}): ApplyResult {
  const bodyRequestId = readBodyRequestId(input.body);
  const current = shouldApplyResponse({
    aborted: input.aborted,
    callRequestId: input.callRequestId,
    latestRequestId: input.latestRequestId,
    bodyRequestId,
  });
  if (!current) {
    if (input.aborted) return { status: "dropped", reason: "aborted" };
    return { status: "dropped", reason: "stale" };
  }
  const view = parseRecommendation(input.body, input.callRequestId);
  if (!view) return { status: "dropped", reason: "unreadable" };
  return { status: "applied", view };
}

/**
 * Compares two recommendations for the reoptimize stage.
 *
 * @param previous - The view that was on screen, or null for the first answer.
 * @param next - The view just applied.
 * @returns Changed lines and whether the change is a new decision.
 * Side effects: none. Does not recompute costs.
 */
export function diffRecommendations(
  previous: RecommendationView | null,
  next: RecommendationView,
): PlanChange {
  if (!previous) {
    return { emphasis: "subtle", lines: [] };
  }
  const lines: PlanChange["lines"] = [];
  const prevChoice = choiceLabel(previous);
  const nextChoice = choiceLabel(next);
  if (prevChoice !== nextChoice) {
    lines.push({ label: "Recommendation", previous: prevChoice, next: nextChoice });
  }
  const prevSold = soldSummary(previous);
  const nextSold = soldSummary(next);
  if (prevSold !== nextSold) {
    lines.push({ label: "Sale", previous: prevSold, next: nextSold });
  }
  if (previous.checkoutMethod !== next.checkoutMethod) {
    lines.push({
      label: "Checkout",
      previous: previous.checkoutMethod ?? "Not stated",
      next: next.checkoutMethod ?? "Not stated",
    });
  }
  if (previous.fundingSource !== next.fundingSource) {
    lines.push({
      label: "Eventual source",
      previous: previous.fundingSource ?? "Not stated",
      next: next.fundingSource ?? "Not stated",
    });
  }
  if (previous.costCents !== next.costCents) {
    lines.push({
      label: "Modeled cost",
      previous: previous.costCents === null ? "Not computed" : plainDollars(previous.costCents),
      next: next.costCents === null ? "Not computed" : plainDollars(next.costCents),
    });
  }
  const decisionChanged =
    previous.infeasible !== next.infeasible || recommendedKey(previous) !== recommendedKey(next);
  return { emphasis: decisionChanged ? "strong" : "subtle", lines };
}

/**
 * Feasible plans may animate their figures. Infeasible plans must not.
 *
 * @param view - Parsed analysis.
 * @returns False when the plan is infeasible.
 * Side effects: none.
 */
export function shouldAnimateAsFeasible(view: RecommendationView): boolean {
  return !view.infeasible;
}

/**
 * Plain status line for the current plan. It does not call a plan funded or safe.
 *
 * @param view - Parsed analysis.
 * @returns A sentence a person can read.
 * Side effects: none.
 */
export function statusLabel(view: RecommendationView): string {
  return decisionHeadline(view.planStatus);
}

function choiceLabel(view: RecommendationView): string {
  if (view.infeasible) return "No feasible strategy";
  const chosen = view.candidates.find((candidate) => candidate.recommended);
  return chosen?.label ?? "Feasible plan";
}

function recommendedKey(view: RecommendationView): string {
  if (view.infeasible) return "infeasible";
  return view.candidates.find((candidate) => candidate.recommended)?.id ?? "none";
}

function readBodyRequestId(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const value = (body as Record<string, unknown>).requestId;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readFundingAnalysis(
  body: unknown,
): { requestId: string | null; analysis: FundingAnalysis } | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const requestId = readBodyRequestId(record);
  const nested = fundingAnalysisSchema.safeParse(record.analysis);
  if (nested.success) return { requestId, analysis: nested.data };
  const direct = fundingAnalysisSchema.safeParse(body);
  if (direct.success) return { requestId, analysis: direct.data };
  if ("requestId" in record) {
    const rest = { ...record };
    delete rest.requestId;
    delete rest.analysis;
    const flat = fundingAnalysisSchema.safeParse(rest);
    if (flat.success) return { requestId, analysis: flat.data };
  }
  return null;
}

function viewFromAnalysis(
  analysis: FundingAnalysis,
  requestId: string,
  raw: unknown,
): RecommendationView {
  const infeasible = analysis.status === "infeasible";
  const chosen =
    analysis.candidates.find(
      (candidate) => candidate.id === analysis.recommendedCandidateId && candidate.feasible,
    ) ?? null;
  const candidates = analysis.candidates.map((candidate) =>
    toCandidate(candidate, !infeasible && candidate.id === analysis.recommendedCandidateId),
  );
  const checkout = infeasible ? null : checkoutCopy(chosen?.checkoutMethod ?? null);
  return {
    requestId,
    planStatus: analysis.status,
    infeasible,
    reason: infeasible ? firstRejection(analysis) : null,
    nextSteps: [],
    why: infeasible ? null : whySentence(chosen, analysis),
    checkoutMethod: checkout?.method ?? null,
    checkoutDetail: checkout?.detail ?? null,
    fundingSource: infeasible ? null : sourceLabel(chosen?.kind ?? null),
    fundingWhen: infeasible ? null : fundingDate(analysis).value,
    fundingWhenLabel: fundingDate(analysis).label,
    costCents: infeasible ? null : (chosen?.costs.totalCents ?? null),
    risk: infeasible ? null : floorRisk(chosen),
    approvalRequired:
      analysis.status === "needs_approval" ? true : analysis.status === "feasible" ? false : null,
    candidates: distinctCandidates(candidates),
    constraints: plainSentences(
      analysis.policiesApplied.map((policy) =>
        plainPolicyLabel(policy.label, policy.instrumentKey),
      ),
    ),
    agents: readAgents(raw),
    provenance: readProvenance(raw),
    raw: analysis,
  };
}

function toCandidate(candidate: FundingAnalysisCandidate, recommended: boolean): CandidateView {
  const note = candidate.portfolioImpact.notes[0] ?? null;
  const rejection = candidate.rejectionReasons[0]?.text ?? null;
  return {
    id: candidate.id,
    label: candidateTitle(candidate),
    recommended: recommended && candidate.feasible,
    feasible: candidate.feasible,
    costCents: candidate.costs.totalCents,
    summary: candidate.feasible
      ? note
        ? plainSentence(note)
        : null
      : rejection
        ? plainSentence(rejection)
        : null,
  };
}

/**
 * The date the decision screen should name.
 * A card plan names the statement whose amount is the purchase. That due date is not
 * the earliest later movement, and it is not the scenario's as-of date.
 * Any other plan names the purchase date.
 */
function fundingDate(analysis: FundingAnalysis): { label: string; value: string | null } {
  const chosen =
    analysis.candidates.find((candidate) => candidate.id === analysis.recommendedCandidateId) ??
    null;
  const purchase = analysis.timeline.markers.find(
    (marker) => marker.kind === "purchase" && marker.amountCents === analysis.purchaseAmountCents,
  );
  const statement = analysis.timeline.markers.find(
    (marker) => marker.kind === "statement" && marker.amountCents === analysis.purchaseAmountCents,
  );
  if (chosen?.checkoutMethod === "card" && statement) {
    return { label: "Statement due", value: formatScenarioDate(statement.date) };
  }
  if (purchase) {
    return { label: "Funding needed", value: formatScenarioDate(purchase.date) };
  }
  const checkout = chosen?.flows.find((flow) => flow.phase === "checkout");
  if (checkout) return { label: "Funding needed", value: formatScenarioDate(checkout.date) };
  const covering = chosen?.flows.find((flow) => flow.amountCents === analysis.purchaseAmountCents);
  if (covering) return { label: "Funding needed", value: formatScenarioDate(covering.date) };
  return { label: "Funding needed", value: null };
}

function whySentence(
  chosen: FundingAnalysisCandidate | null,
  analysis: FundingAnalysis,
): string | null {
  const constraints = new Set(
    analysis.policiesApplied.map((policy) => plainPolicyLabel(policy.label, policy.instrumentKey)),
  );
  const notes = plainSentences(chosen?.portfolioImpact.notes ?? []);
  return notes.find((note) => !constraints.has(note)) ?? notes[0] ?? null;
}

function soldSummary(view: RecommendationView): string {
  const chosen = view.raw.candidates.find(
    (candidate) => candidate.id === view.raw.recommendedCandidateId,
  );
  const keys = chosen?.portfolioImpact.soldInstrumentKeys ?? [];
  if (keys.length === 0) return "No holdings sold";
  return keys.map((key) => plainTicker(key)).join(" and ");
}

function floorRisk(candidate: FundingAnalysisCandidate | null): string | null {
  const breach = candidate?.floorViolations[0];
  if (!breach) return null;
  return `Reserve short by ${plainDollars(breach.shortfallCents)} on ${formatScenarioDate(breach.date)}.`;
}

function checkoutCopy(
  method: FundingAnalysisCandidate["checkoutMethod"] | null,
): { method: string; detail: string } | null {
  if (method === "card") {
    return {
      method: "Credit card",
      detail: "Available credit drops now. Checking does not. The statement is paid later.",
    };
  }
  if (method === "debit") {
    return { method: "Checking", detail: "Checking drops on the purchase date." };
  }
  return null;
}

function sourceLabel(kind: FundingAnalysisCandidate["kind"] | null): string | null {
  switch (kind) {
    case "cash":
      return "Checking or savings";
    case "card_then_fund":
      return "Money set aside for the later statement";
    case "liquidate":
      return "Eligible investments";
    case "credit_line":
      return "Approved credit";
    case "hybrid":
      return "A mix of sources";
    default:
      return null;
  }
}

function firstRejection(analysis: FundingAnalysis): string | null {
  for (const candidate of analysis.candidates) {
    const text = candidate.rejectionReasons[0]?.text;
    if (text) return plainSentence(text);
  }
  return null;
}

function distinctCandidates(candidates: CandidateView[]): CandidateView[] {
  const seen = new Set<string>();
  const out: CandidateView[] = [];
  for (const candidate of candidates) {
    const key = `${candidate.label}|${candidate.feasible}|${candidate.costCents ?? "x"}|${candidate.summary ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

function readAgents(raw: unknown): AgentView[] {
  if (!raw || typeof raw !== "object") return [];
  const value = (raw as { agents?: unknown }).agents;
  if (!Array.isArray(value)) return [];
  const agents: AgentView[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { name?: unknown; provider?: unknown; status?: unknown; detail?: unknown };
    const name =
      typeof row.name === "string"
        ? row.name
        : typeof row.provider === "string"
          ? row.provider
          : null;
    const status = agentStatus(row.status);
    if (!name || !status) continue;
    agents.push({
      name,
      status,
      detail: typeof row.detail === "string" ? row.detail : null,
    });
  }
  return agents;
}

function agentStatus(value: unknown): AgentView["status"] | null {
  if (value === "completed" || value === "complete") return "complete";
  if (value === "running" || value === "in_progress" || value === "pending") return "pending";
  if (value === "not_configured") return "not_configured";
  if (value === "failed" || value === "timed_out") return "failed";
  return null;
}

function readProvenance(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const value = (raw as { provenance?: unknown }).provenance;
  return typeof value === "string" && value.includes(" ") ? value : null;
}
