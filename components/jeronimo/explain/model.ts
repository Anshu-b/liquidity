/**
 * @module
 * Copy for the Explain stage.
 *
 * Every dollar figure is an integer cent amount from `FundingAnalysis`, passed
 * through `formatCents`. This module does not rank again, invent a candidate,
 * or attach a duration. A chart is omitted when fewer than two different
 * modeled costs were published.
 */
import type {
  FundingAnalysis,
  FundingAnalysisCandidate,
  FundingAnalysisNode,
  FundingNodeKind,
} from "@/lib/contracts/fundingAnalysis";
import {
  formatCents,
  formatScenarioDate,
  publishedCostLines,
} from "@/components/jeronimo/motion/format";

/** Visible status of one published candidate. */
export type ExplainStatus = "chosen" | "costlier" | "feasible" | "rejected";

/** Words for `ExplainStatus`. The badge text is the status. Color only repeats it. */
export const STATUS_LABEL: Record<ExplainStatus, string> = {
  chosen: "Chosen",
  costlier: "Feasible, but costlier",
  feasible: "Feasible",
  rejected: "Rejected",
};

/** One row in the ranked list. `id` is for selection. The screen does not print it. */
export interface ExplainAlternative {
  id: string;
  name: string;
  /** Integer cents, or null when the engine withheld `totalCents`. */
  costCents: number | null;
  /** Dollars from `formatCents`, or "Not computed" when `costCents` is null. */
  costLabel: string;
  status: ExplainStatus;
  statusLabel: string;
  reason: string;
}

/** One bar. `share` is `costCents / max`, from 0 to 1. It is not a second price. */
export interface ExplainChartBar {
  id: string;
  name: string;
  costCents: number;
  costLabel: string;
  share: number;
  chosen: boolean;
}

/**
 * Cost comparison chart.
 * Present only when at least two published totals differ.
 */
export interface ExplainChartModel {
  title: string;
  /** Y-axis title. The bars are plans. */
  yAxis: string;
  /** X-axis title, including the formatted endpoints. */
  xAxis: string;
  /** Largest published total on the chart, in cents. The axis end. */
  maxCents: number;
  /** Plans with a null total. They stay in the list and off the chart. */
  omittedCount: number;
  bars: ExplainChartBar[];
}

/** One recorded step. `details` are hidden until the person expands the log. */
export interface ExplainActivityStep {
  id: string;
  title: string;
  summary: string;
  details: string[];
}

/**
 * Everything the Explain stage is allowed to say about one response.
 * Strings are plain language. Raw policy codes and cent integers are not included.
 */
export interface ExplainModel {
  verdict: string;
  alternatives: ExplainAlternative[];
  chart: ExplainChartModel | null;
  steps: ExplainActivityStep[];
}

const RAW_CODE =
  /POLICY_[A-Z0-9_]+|US_EQUITY:|US_BOND:|CRYPTO:|\bnever_sell\b|\bavoid_selling\b|\bapproval_required\b|\bmin_units_held\b|\bcents\b/;

/**
 * Builds the Explain-stage model from one analysis.
 *
 * @param analysis - Engine response. Amounts are integer cents. Dates are `YYYY-MM-DD`.
 * @returns The verdict, every published candidate, a chart when costs differ, and activity steps.
 * An empty candidate list returns a verdict and no rows. It does not invent a plan.
 * Side effects: none.
 */
export function explainChoice(analysis: FundingAnalysis): ExplainModel {
  const names = compositionNames(analysis);
  const chosen = recommended(analysis);
  const alternatives = displayOrder(analysis).map((candidate) =>
    toAlternative(candidate, analysis, names, chosen),
  );
  return {
    verdict: verdictSentence(analysis, names, chosen),
    alternatives,
    chart: chartModel(alternatives),
    steps: activitySteps(analysis, names, chosen),
  };
}

/**
 * Joins the user-visible sentences so a test can reject raw codes.
 *
 * @param model - Result of `explainChoice`.
 * @returns The verdict, rows, chart labels, and activity lines, separated by newlines.
 * Side effects: none.
 */
export function visibleCopy(model: ExplainModel): string {
  const chart = model.chart;
  return [
    model.verdict,
    ...model.alternatives.flatMap((row) => [row.name, row.costLabel, row.statusLabel, row.reason]),
    chart?.title ?? "",
    chart?.xAxis ?? "",
    chart?.yAxis ?? "",
    ...(chart?.bars.flatMap((bar) => [bar.name, bar.costLabel]) ?? []),
    ...model.steps.flatMap((step) => [step.title, step.summary, ...step.details]),
  ].join("\n");
}

function recommended(analysis: FundingAnalysis): FundingAnalysisCandidate | null {
  if (!analysis.recommendedCandidateId) return null;
  return (
    analysis.candidates.find(
      (candidate) => candidate.id === analysis.recommendedCandidateId && candidate.feasible,
    ) ?? null
  );
}

function displayOrder(analysis: FundingAnalysis): FundingAnalysisCandidate[] {
  const chosenId = analysis.recommendedCandidateId;
  const chosen = analysis.candidates.filter(
    (candidate) => candidate.id === chosenId && candidate.feasible,
  );
  const feasible = analysis.candidates.filter(
    (candidate) => candidate.feasible && candidate.id !== chosenId,
  );
  const rejected = analysis.candidates.filter((candidate) => !candidate.feasible);
  return [...chosen, ...feasible, ...rejected];
}

function toAlternative(
  candidate: FundingAnalysisCandidate,
  analysis: FundingAnalysis,
  names: Map<string, string>,
  chosen: FundingAnalysisCandidate | null,
): ExplainAlternative {
  const status = statusFor(candidate, chosen);
  return {
    id: candidate.id,
    name: names.get(candidate.id) ?? "Plan",
    costCents: candidate.costs.totalCents,
    costLabel: dollarLabel(candidate.costs.totalCents),
    status,
    statusLabel: STATUS_LABEL[status],
    reason: reasonFor(candidate, analysis, status, chosen),
  };
}

function statusFor(
  candidate: FundingAnalysisCandidate,
  chosen: FundingAnalysisCandidate | null,
): ExplainStatus {
  if (chosen && candidate.id === chosen.id) return "chosen";
  if (!candidate.feasible) return "rejected";
  const chosenCost = chosen?.costs.totalCents;
  const cost = candidate.costs.totalCents;
  if (chosenCost !== null && chosenCost !== undefined && cost !== null && cost > chosenCost) {
    return "costlier";
  }
  return "feasible";
}

function reasonFor(
  candidate: FundingAnalysisCandidate,
  analysis: FundingAnalysis,
  status: ExplainStatus,
  chosen: FundingAnalysisCandidate | null,
): string {
  if (status === "chosen") return chosenReason(candidate, analysis);
  if (candidate.feasible) return feasibleReason(candidate, chosen);
  return rejectedReason(candidate, analysis);
}

function chosenReason(chosen: FundingAnalysisCandidate, analysis: FundingAnalysis): string {
  const cost = chosen.costs.totalCents;
  const peers = pricedPeers(analysis, chosen.id);
  if (cost === null) return "The engine chose this plan and did not publish a modeled cost.";
  if (peers.length === 0) return "The only plan that covers this purchase.";
  if (peers.every((peer) => (peer.costs.totalCents ?? 0) > cost)) {
    return "Lowest modeled cost of the plans that cover this purchase.";
  }
  if (peers.some((peer) => (peer.costs.totalCents ?? 0) < cost)) {
    return "The engine chose this plan even though another complete plan costs less.";
  }
  return "Tied for the lowest modeled cost of the plans that cover this purchase.";
}

function feasibleReason(
  candidate: FundingAnalysisCandidate,
  chosen: FundingAnalysisCandidate | null,
): string {
  const cost = candidate.costs.totalCents;
  const chosenCost = chosen?.costs.totalCents ?? null;
  if (cost !== null && chosenCost !== null && cost > chosenCost) {
    return `Costs ${formatCents(cost - chosenCost)} more than the plan we chose.`;
  }
  if (cost !== null && chosenCost !== null && cost < chosenCost) {
    return `Its modeled cost is ${formatCents(cost)}, lower than the plan the engine chose.`;
  }
  if (cost !== null && chosenCost !== null && cost === chosenCost) {
    return "Covers this purchase at the same modeled cost as the plan we chose.";
  }
  return "Covers this purchase. The engine recommended a different plan.";
}

function rejectedReason(candidate: FundingAnalysisCandidate, analysis: FundingAnalysis): string {
  const protectedNames = protectedSaleNames(candidate, analysis);
  if (protectedNames.length > 0) {
    return `Sells ${joinLabels(protectedNames)}, which you protected.`;
  }
  if (hasCode(candidate, "settlement_too_late")) {
    return firstCleanSentence(candidate) ?? "The money would not arrive before it is needed.";
  }
  const gap = shortfallFromText(candidate);
  if (gap !== null) {
    return `Leaves you ${formatCents(gap)} short of your safety cushion.`;
  }
  if (hasCode(candidate, "unapproved_credit")) {
    return "It depends on credit that is not already approved.";
  }
  if (hasCode(candidate, "blocked_by_policy")) {
    return "It breaks a rule you set on what can be sold.";
  }
  const clean = firstCleanSentence(candidate);
  if (clean) return clean;
  if (candidate.floorViolations.length > 0) {
    const worst = Math.max(...candidate.floorViolations.map((row) => row.shortfallCents));
    return `Leaves you ${formatCents(worst)} short of your safety cushion.`;
  }
  return "This is not a complete way to pay.";
}

function verdictSentence(
  analysis: FundingAnalysis,
  names: Map<string, string>,
  chosen: FundingAnalysisCandidate | null,
): string {
  const count = analysis.candidates.length;
  if (!chosen) {
    const gaps = analysis.candidates
      .map((candidate) => shortfallFromText(candidate))
      .filter((gap): gap is number => gap !== null);
    if (count === 0) return "The engine returned no plans to compare.";
    if (gaps.length > 0) {
      const smallest = Math.min(...gaps);
      return `None of the ${count} plans cover ${analysis.merchant}, and the smallest reserve gap is ${formatCents(smallest)}.`;
    }
    return `None of the ${count} plans cover ${analysis.merchant} and still hold the reserve.`;
  }
  const name = names.get(chosen.id) ?? "This plan";
  const cost = chosen.costs.totalCents;
  if (cost === null) {
    return `We recommend ${name}, and the engine did not publish a modeled cost for it.`;
  }
  const peers = pricedPeers(analysis, chosen.id);
  const higher = peers
    .filter((peer) => (peer.costs.totalCents ?? 0) > cost)
    .sort((left, right) => (left.costs.totalCents ?? 0) - (right.costs.totalCents ?? 0));
  const next = higher[0];
  if (next && next.costs.totalCents !== null) {
    return `We recommend ${name} because it costs ${formatCents(cost)}, which is ${formatCents(next.costs.totalCents - cost)} less than the next plan that also covers ${analysis.merchant}.`;
  }
  const lower = peers.find((peer) => (peer.costs.totalCents ?? 0) < cost);
  if (lower) {
    return `The engine recommends ${name} at ${formatCents(cost)}.`;
  }
  if (peers.length > 0) {
    return `We recommend ${name} because it covers ${analysis.merchant} at ${formatCents(cost)}, tied with another complete plan.`;
  }
  return `We recommend ${name} because it is the only plan that covers ${analysis.merchant}, at a modeled cost of ${formatCents(cost)}.`;
}

function chartModel(alternatives: readonly ExplainAlternative[]): ExplainChartModel | null {
  const priced = alternatives.filter(
    (row): row is ExplainAlternative & { costCents: number } => row.costCents !== null,
  );
  const omittedCount = alternatives.length - priced.length;
  if (priced.length < 2) return null;
  const maxCents = Math.max(...priced.map((row) => row.costCents));
  const minCents = Math.min(...priced.map((row) => row.costCents));
  if (maxCents === minCents || maxCents <= 0) return null;
  return {
    title: "Modeled cost of each complete plan",
    yAxis: "Plan",
    xAxis: `Modeled cost, from ${formatCents(0)} to ${formatCents(maxCents)}`,
    maxCents,
    omittedCount,
    bars: priced.map((row) => ({
      id: row.id,
      name: row.name,
      costCents: row.costCents,
      costLabel: row.costLabel,
      share: row.costCents / maxCents,
      chosen: row.status === "chosen",
    })),
  };
}

function activitySteps(
  analysis: FundingAnalysis,
  names: Map<string, string>,
  chosen: FundingAnalysisCandidate | null,
): ExplainActivityStep[] {
  if (analysis.candidates.length === 0) return [];
  const steps: ExplainActivityStep[] = [];
  const accounts = readAccounts(analysis);
  if (accounts) steps.push(accounts);
  const guarded = checkedProtection(analysis);
  if (guarded) steps.push(guarded);
  steps.push(builtOptions(analysis, names));
  steps.push(pricedPlans(analysis, names));
  steps.push(rankedPlans(analysis, names, chosen));
  return steps;
}

function readAccounts(analysis: FundingAnalysis): ExplainActivityStep | null {
  const nodes = analysis.nodes;
  const checking = nodes.filter((node) => node.kind === "checking");
  const savings = nodes.filter((node) => node.kind === "savings");
  const cards = nodes.filter((node) => node.kind === "card");
  const lines = nodes.filter((node) => node.kind === "credit_line");
  const holdings = nodes.filter((node) => node.kind === "holding");
  const bits: string[] = [];
  if (checking.length > 0) bits.push(checking.length === 1 ? "checking" : "the checking accounts");
  if (savings.length > 0) bits.push(savings.length === 1 ? "savings" : "the savings accounts");
  if (cards.length > 0) bits.push(cards.length === 1 ? "the card" : "the cards");
  if (lines.length > 0) bits.push(lines.length === 1 ? "the credit line" : "the credit lines");
  if (holdings.length > 0) {
    bits.push(`${holdings.length} ${holdings.length === 1 ? "holding" : "holdings"}`);
  }
  if (bits.length === 0) return null;
  const details = [...checking, ...savings, ...cards, ...lines, ...holdings].map(accountDetail);
  return {
    id: "accounts",
    title: "Read the accounts",
    summary: `Read ${joinLabels(bits)}.`,
    details,
  };
}

function accountDetail(node: FundingAnalysisNode): string {
  const amount = formatCents(node.balanceCents);
  if (node.kind === "checking") return `Checking holds ${amount}.`;
  if (node.kind === "savings") return `Savings holds ${amount}.`;
  if (node.kind === "card") return `The card has ${amount} available.`;
  if (node.kind === "credit_line") return `${speakLabel(node.label)} has ${amount} available.`;
  if (node.kind === "holding") {
    const name = speakLabel(node.label);
    return node.locked
      ? `${name} is valued at ${amount}, and it stays unsold.`
      : `${name} is valued at ${amount}.`;
  }
  return `${speakLabel(node.label)} is ${amount}.`;
}

function checkedProtection(analysis: FundingAnalysis): ExplainActivityStep | null {
  const names = protectedSubjects(analysis);
  if (names.length === 0) return null;
  const rules = new Set(analysis.policiesApplied.map((policy) => policy.rule));
  const staysUnsold =
    rules.size === 0 || ([...rules].every((rule) => rule === "never_sell") && rules.size > 0);
  const summary = staysUnsold
    ? `Checked ${joinLabels(names)}. ${names.length === 1 ? "It stays unsold." : "They stay unsold."}`
    : `Checked ${joinLabels(names)}.`;
  const details = analysis.policiesApplied.map((policy) => {
    const name = speakKey(policy.instrumentKey) ?? "A restricted holding";
    return `${name}: ${ruleSentence(policy.rule)}.`;
  });
  if (details.length === 0) {
    for (const name of names) details.push(`${name} is locked on this response.`);
  }
  return {
    id: "protected",
    title: "Checked what you protected",
    summary,
    details,
  };
}

function builtOptions(analysis: FundingAnalysis, names: Map<string, string>): ExplainActivityStep {
  const count = analysis.candidates.length;
  return {
    id: "candidates",
    title: "Built the options",
    summary: `Built ${count} ${count === 1 ? "way" : "ways"} to pay for ${analysis.merchant}.`,
    details: analysis.candidates.map((candidate) => names.get(candidate.id) ?? "Plan"),
  };
}

function pricedPlans(analysis: FundingAnalysis, names: Map<string, string>): ExplainActivityStep {
  const priced = analysis.candidates.filter((candidate) => candidate.costs.totalCents !== null);
  const floor = formatCents(analysis.timeline.checkingFloorCents);
  const taxed = analysis.candidates.some(
    (candidate) =>
      candidate.costs.combinedTaxCents !== null ||
      candidate.costs.shortTermTaxCents !== null ||
      candidate.costs.longTermTaxCents !== null,
  );
  const priceClause =
    priced.length === 0
      ? "No complete plan published a modeled cost."
      : taxed
        ? `Priced capital-gains tax on ${priced.length} complete ${priced.length === 1 ? "plan" : "plans"}.`
        : `Priced ${priced.length} complete ${priced.length === 1 ? "plan" : "plans"}.`;
  const details = priced.flatMap((candidate) => priceLines(candidate, names));
  details.push(
    `Checking reserve is ${floor}. Savings reserve is ${formatCents(analysis.timeline.savingsFloorCents)}.`,
  );
  for (const candidate of analysis.candidates) {
    const gap = shortfallFromText(candidate);
    if (gap === null) continue;
    const name = names.get(candidate.id) ?? "A plan";
    details.push(`${name}: ${formatCents(gap)} short of the checking reserve.`);
  }
  return {
    id: "priced",
    title: "Priced the plans",
    summary: `${priceClause} Checked the ${floor} checking reserve.`,
    details,
  };
}

function priceLines(candidate: FundingAnalysisCandidate, names: Map<string, string>): string[] {
  if (candidate.costs.totalCents === null) return [];
  const name = names.get(candidate.id) ?? "Plan";
  const parts = publishedCostLines(candidate.costs).map(
    (line) => `${line.label} ${formatCents(line.amountCents)}`,
  );
  const body = parts.length > 0 ? `: ${parts.join(". ")}.` : ".";
  return [`${name} totals ${formatCents(candidate.costs.totalCents)}${body}`];
}

function rankedPlans(
  analysis: FundingAnalysis,
  names: Map<string, string>,
  chosen: FundingAnalysisCandidate | null,
): ExplainActivityStep {
  if (!chosen || chosen.costs.totalCents === null) {
    return {
      id: "ranked",
      title: "Ranked them",
      summary:
        analysis.candidates.length === 0
          ? "The response did not include a plan."
          : `Ranked ${analysis.candidates.length} plans. None can cover this purchase.`,
      details: ["No plan was recommended."],
    };
  }
  const name = names.get(chosen.id) ?? "This plan";
  const cost = chosen.costs.totalCents;
  const peers = pricedPeers(analysis, chosen.id);
  const higher = peers
    .filter((peer) => (peer.costs.totalCents ?? 0) > cost)
    .sort((left, right) => (left.costs.totalCents ?? 0) - (right.costs.totalCents ?? 0));
  const next = higher[0];
  const lowest = peers.every((peer) => (peer.costs.totalCents ?? 0) >= cost);
  const summary =
    next && lowest
      ? `Ranked by modeled cost and chose ${name} at ${formatCents(cost)}.`
      : `The engine chose ${name} at ${formatCents(cost)}.`;
  const details = [
    next && next.costs.totalCents !== null
      ? `${name} at ${formatCents(cost)}. ${names.get(next.id) ?? "The next plan"} at ${formatCents(next.costs.totalCents)}.`
      : `${name} is the only complete plan, at ${formatCents(cost)}.`,
  ];
  return { id: "ranked", title: "Ranked them", summary, details };
}

function compositionNames(analysis: FundingAnalysis): Map<string, string> {
  const base = analysis.candidates.map((candidate) => ({
    id: candidate.id,
    name: compositionName(candidate, analysis.nodes),
  }));
  const counts = new Map<string, number>();
  for (const row of base) counts.set(row.name, (counts.get(row.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map<string, string>();
  for (const row of base) {
    if ((counts.get(row.name) ?? 0) < 2) {
      names.set(row.id, row.name);
      continue;
    }
    const index = (seen.get(row.name) ?? 0) + 1;
    seen.set(row.name, index);
    const candidate = analysis.candidates.find((item) => item.id === row.id);
    const extra = candidate ? nameSuffix(candidate) : null;
    names.set(row.id, extra ? `${row.name} (${extra})` : row.name);
  }
  return names;
}

function compositionName(
  candidate: FundingAnalysisCandidate,
  nodes: readonly FundingAnalysisNode[],
): string {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sources: { label: string; kind: FundingNodeKind }[] = [];
  const add = (nodeId: string) => {
    const node = byId.get(nodeId);
    if (!node) return;
    if (
      node.kind === "card" ||
      node.kind === "purchase" ||
      node.kind === "statement" ||
      node.kind === "bill" ||
      node.kind === "paycheck"
    ) {
      return;
    }
    const label = speakLabel(node.label);
    if (sources.some((source) => source.label === label)) return;
    sources.push({ label, kind: node.kind });
  };
  for (const flow of candidate.flows) {
    if (flow.phase === "later") add(flow.fromNode);
  }
  for (const flow of candidate.flows) {
    if (flow.phase === "checkout") add(flow.fromNode);
  }
  if (sources.length === 0) {
    if (candidate.checkoutMethod === "debit") return "Pay from checking at the register";
    if (candidate.kind === "cash") return "Checking and savings";
    return "No funding movement";
  }
  const labels = sources.map((source) => source.label);
  if (sources.every((source) => source.kind === "holding")) {
    return `Sell ${joinLabels(labels)}`;
  }
  return joinLabels(labels);
}

function nameSuffix(candidate: FundingAnalysisCandidate): string | null {
  const dates = candidate.flows.map((flow) => flow.date).sort();
  const date = dates[0];
  return date ? formatScenarioDate(date) : null;
}

function protectedSaleNames(
  candidate: FundingAnalysisCandidate,
  analysis: FundingAnalysis,
): string[] {
  const blocked = new Set(
    analysis.policiesApplied
      .filter((policy) => policy.rule === "never_sell" || policy.rule === "avoid_selling")
      .map((policy) => policy.instrumentKey),
  );
  const names: string[] = [];
  for (const key of candidate.portfolioImpact.soldInstrumentKeys) {
    if (!blocked.has(key)) continue;
    const spoken = speakKey(key);
    if (spoken) names.push(spoken);
  }
  const byId = new Map(analysis.nodes.map((node) => [node.id, node]));
  for (const flow of candidate.flows) {
    const node = byId.get(flow.fromNode);
    if (node?.kind === "holding" && node.locked) names.push(speakLabel(node.label));
  }
  return unique(names);
}

function protectedSubjects(analysis: FundingAnalysis): string[] {
  const names: string[] = [];
  for (const policy of analysis.policiesApplied) {
    const spoken = speakKey(policy.instrumentKey);
    if (spoken) names.push(spoken);
  }
  for (const node of analysis.nodes) {
    if (node.kind === "holding" && node.locked) names.push(speakLabel(node.label));
  }
  if (names.length === 0 && analysis.policiesApplied.length > 0) {
    names.push("a restricted holding");
  }
  return unique(names);
}

function pricedPeers(analysis: FundingAnalysis, chosenId: string): FundingAnalysisCandidate[] {
  return analysis.candidates.filter(
    (candidate) =>
      candidate.id !== chosenId && candidate.feasible && candidate.costs.totalCents !== null,
  );
}

function shortfallFromText(candidate: FundingAnalysisCandidate): number | null {
  for (const reason of candidate.rejectionReasons) {
    const match = /short (\d+) cents/.exec(reason.text);
    if (!match?.[1]) continue;
    const amount = Number(match[1]);
    if (Number.isSafeInteger(amount)) return amount;
  }
  return null;
}

function hasCode(candidate: FundingAnalysisCandidate, code: string): boolean {
  return candidate.rejectionReasons.some((reason) => reason.code === code);
}

function firstCleanSentence(candidate: FundingAnalysisCandidate): string | null {
  for (const reason of candidate.rejectionReasons) {
    const clean = sanitizeSentence(reason.text);
    if (clean) return clean;
  }
  return null;
}

/**
 * Turns one engine sentence into plain language.
 * Returns null when a code would still be visible.
 */
function sanitizeSentence(text: string): string | null {
  let sentence = text;
  sentence = sentence.replace(
    /\b(?:US_EQUITY|US_BOND|CRYPTO):([A-Z0-9][A-Z0-9./-]*)/g,
    (_match, symbol: string) => speakLabel(symbol),
  );
  sentence = sentence.replace(/\bPOLICY_[A-Z0-9_]+(?::)?/g, "");
  sentence = sentence.replace(/\bnever_sell\b/g, "do not sell");
  sentence = sentence.replace(/\bavoid_selling\b/g, "avoid selling");
  sentence = sentence.replace(/\bapproval_required\b/g, "approval required");
  sentence = sentence.replace(/\bmin_units_held\b/g, "minimum units");
  sentence = sentence.replace(/\b(\d+) cents\b/g, (_match, amount: string) => {
    const parsed = Number(amount);
    return Number.isSafeInteger(parsed) ? formatCents(parsed) : "";
  });
  sentence = sentence.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (_match, date: string) =>
    formatScenarioDate(date),
  );
  sentence = sentence
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[:\-–,\s]+/, "");
  const first = sentence.split(/(?<=\.)\s/)[0]?.trim() ?? "";
  if (!first || RAW_CODE.test(first)) return null;
  return first;
}

function dollarLabel(amountCents: number | null): string {
  if (amountCents === null) return "Not computed";
  return formatCents(amountCents);
}

function speakLabel(label: string): string {
  if (label.trim().toUpperCase() === "NVDA") return "NVIDIA";
  return label;
}

function speakKey(key: string): string | null {
  const match = /^(?:US_EQUITY|US_BOND|CRYPTO):([A-Z0-9][A-Z0-9./-]*)$/.exec(key);
  if (!match?.[1]) return null;
  return speakLabel(match[1]);
}

function ruleSentence(rule: string): string {
  if (rule === "never_sell") return "you asked us not to sell it";
  if (rule === "avoid_selling") return "you asked us to avoid selling it";
  if (rule === "approval_required") return "selling it needs its own approval";
  if (rule === "min_units_held") return "you set a minimum number of units to keep";
  return "you set a limit on it";
}

function joinLabels(labels: readonly string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0] ?? "";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}
