/**
 * @module
 * Plain-language plan text for the chat.
 *
 * Every dollar comes from an engine object the route already computed.
 * This file does not call the optimizer and does not invent a cost.
 */
import { cents, formatUsd } from "@/lib/contracts";
import { WITHHELD_MERCHANT } from "@/lib/planChat/messages";
import type { FundingAnalysis } from "@/lib/contracts/fundingAnalysis";
import type { StudioStrategy, StudioView } from "@/lib/demo/capitalStudio/types";
import { explainChoice } from "@/components/jeronimo/explain/model";
import { cardRoomAfterCheckout } from "@/components/jeronimo/flow/layout";
import { formatScenarioDate, publishedCostLines } from "@/components/jeronimo/motion/format";
import { candidateCostLabel, holdingWithKind } from "@/components/jeronimo/state/plainCopy";
import { parseRecommendation, statusLabel } from "@/components/jeronimo/state/model";
import { describeTwist } from "@/components/jeronimo/twist/compare";

/** Which Jeronimo stage the question is about. */
export type JeronimoPlanStage = "reveal" | "stress" | "explain";

/** Facts the Stress test controls show, already validated by the route. */
export interface JeronimoStageFacts {
  /** Unmarked run. Present when this run applied a price drop. */
  baseline?: FundingAnalysis;
  /** Paycheck date from the control, `YYYY-MM-DD`. */
  paycheckDate?: string;
}

/** Fields the custom results panel already shows. Amounts are integer cents. */
export interface CustomPlanFacts {
  personaName: string;
  asOfLabel: string;
  headline: string;
  recommendation: string;
  purchaseCents: number;
  /** Diagram target. This is the bill, not the plan's total cost. */
  targetLabel: string;
  targetCents: number;
  dueLines: { label: string; cents: number; dueOn?: string }[];
  netWorthCents: number;
  shortfallCents: number | null;
  addedCosts: { label: string; cents: number; note?: string }[];
  totalCents: number | null;
  alternatives: { title: string; reason: string }[];
  stressActive: boolean;
  stressNote: string | null;
  /** Loan term, formula, and repayment limit already shown on the sandbox. */
  calculation?: {
    term: string;
    methodNote: string;
    formulas: string[];
    repayment: string;
    windowNote?: string;
  } | null;
  mixLabel: string;
  disclaimer: string;
  feasible: boolean;
  flows: { label: string; amountCents: number; date: string; note: string }[];
  checkingCents: number | null;
  savingsCents: number | null;
}

/**
 * Writes the Jeronimo plan the named stage is showing.
 *
 * @param analysis - Engine analysis. Amounts are integer cents.
 * @param shockDecimal - Decline the server applied. `0.2` is 20%. `0` leaves marks alone.
 * @param stage - `reveal` and `stress` quote the recommendation on that stage. `explain` quotes the choice.
 * @param facts - Stress-test control values the server already accepted. Omitted fields are left out.
 * @returns Lines a model may quote. Dollar figures use `formatUsd`.
 * Side effects: none.
 */
export function linesFromJeronimo(
  analysis: FundingAnalysis,
  shockDecimal: number,
  stage: JeronimoPlanStage = "explain",
  facts?: JeronimoStageFacts,
): string[] {
  if (stage === "reveal" || stage === "stress") {
    return linesForRecommendation(analysis, shockDecimal, stage, facts);
  }
  const model = explainChoice(analysis);
  const names = new Map(model.alternatives.map((row) => [row.id, row.name]));
  const lines = [
    "Stage: Explain.",
    "Persona: Jeronimo. Fictional group dinner. This is a model. Nothing is approved, funded, or executed.",
    `Purchase: ${money(analysis.purchaseAmountCents)} at ${analysis.merchant}.`,
    model.verdict,
  ];
  for (const node of analysis.nodes) {
    if (node.kind === "checking" || node.kind === "savings") {
      lines.push(`${node.label} shown: ${money(node.balanceCents)}.`);
    } else if (node.kind === "holding") {
      const locked = node.locked ? " Protected, so it is not sold." : "";
      lines.push(`${holdingWithKind(node.label)} shown: ${money(node.balanceCents)}.${locked}`);
    } else if (node.kind === "card") {
      lines.push(cardRoomLine(analysis, node));
    }
  }
  const invested = analysis.nodes
    .filter((node) => node.kind === "holding")
    .reduce((sum, node) => sum + node.balanceCents, 0);
  if (invested > 0) lines.push(`Invested balance shown: ${money(invested)}.`);
  lines.push(
    `Checking reserve: ${money(analysis.timeline.checkingFloorCents)}. Savings reserve: ${money(analysis.timeline.savingsFloorCents)}.`,
  );
  const percent = Math.round(shockDecimal * 100);
  lines.push(
    percent > 0
      ? `Prices in this run are marked down by ${percent}%.`
      : "Prices in this run are the scenario marks. No market drop is applied.",
  );
  for (const row of model.alternatives) {
    lines.push(`${row.name}: ${row.costLabel}. ${row.statusLabel}. ${row.reason}`);
  }
  for (const candidate of analysis.candidates) {
    const name = names.get(candidate.id) ?? "Plan";
    lines.push(
      `${name} fees: ${money(candidate.costs.feesCents)}. Interest: ${money(candidate.costs.interestCents)}.`,
    );
    if (candidate.costs.combinedTaxCents !== null) {
      lines.push(`${name} illustrative tax: ${money(candidate.costs.combinedTaxCents)}.`);
    }
    if (candidate.costs.totalCents !== null) {
      lines.push(`${name} modeled cost: ${money(candidate.costs.totalCents)}.`);
    }
  }
  return finish(lines);
}

/**
 * One sentence comparing the unshocked Jeronimo run.
 *
 * @param analysis - The same knobs with the market drop turned off.
 * @returns The Explain verdict for that run, labeled as the comparison.
 * Side effects: none.
 */
export function jeronimoBaselineLine(analysis: FundingAnalysis): string {
  return (
    finish([
      `Without the price drop, the screen would say: ${explainChoice(analysis).verdict}`,
    ])[0] ?? ""
  );
}

/**
 * Writes the recommendation Reveal and Stress test show.
 *
 * @param analysis - Engine analysis for the knobs on that stage. Amounts are integer cents.
 * @param shockDecimal - Decline the server applied. `0.2` is 20%.
 * @param stage - `reveal` or `stress`.
 * @param facts - Control values. The unmarked comparison is included only for Stress test.
 * @returns Lines a model may quote. An unreadable analysis returns no lines.
 * Side effects: none.
 */
function linesForRecommendation(
  analysis: FundingAnalysis,
  shockDecimal: number,
  stage: "reveal" | "stress",
  facts?: JeronimoStageFacts,
): string[] {
  const view = parseRecommendation(analysis, "plan-chat");
  if (!view) return [];
  const lines = [
    stage === "stress" ? "Stage: Stress test." : "Stage: Reveal.",
    "Persona: Jeronimo. Fictional group dinner. This is a model. Nothing is approved, funded, or executed.",
    `Purchase: ${money(analysis.purchaseAmountCents)} at ${analysis.merchant}.`,
    `Recommendation: ${statusLabel(view)}`,
  ];
  if (view.infeasible) {
    lines.push(view.reason ?? "The engine did not add a separate reason.");
    lines.push("Next, change the purchase, the reserve, or the paycheck date, then ask again.");
  } else {
    lines.push(`Checkout: ${view.checkoutMethod ?? "Not stated"}.`);
    if (view.checkoutDetail) lines.push(view.checkoutDetail);
    lines.push(`Eventual source: ${view.fundingSource ?? "Not stated"}.`);
    lines.push(`${view.fundingWhenLabel}: ${view.fundingWhen ?? "Not stated"}.`);
    lines.push(
      `Modeled cost: ${view.costCents === null ? "Not computed" : money(view.costCents)}.`,
    );
    lines.push(...transactionLines(analysis));
    lines.push(`Reserve: ${view.risk ?? "No reserve breach was reported."}`);
    lines.push(`Approval: ${approvalLine(view.approvalRequired)}`);
    if (view.why) lines.push(view.why);
  }
  for (const row of view.candidates) {
    const badge = row.recommended ? "Recommendation" : row.feasible ? "Feasible" : "Not feasible";
    const summary = row.summary ? ` ${row.summary}` : "";
    lines.push(
      `${row.label}: ${candidateCostLabel(row.costCents, row.feasible)}. ${badge}.${summary}`,
    );
  }
  lines.push(...shownBalances(analysis));
  const percent = Math.round(shockDecimal * 100);
  lines.push(
    percent > 0
      ? `Prices in this run are marked down by ${percent}%.`
      : "Prices in this run are the scenario marks. No market drop is applied.",
  );
  if (stage === "stress") {
    const nvidia = analysis.nodes.find((node) => node.kind === "holding" && node.label === "NVDA");
    lines.push(
      nvidia?.locked
        ? "Protect NVIDIA: locked out of a sale."
        : "Protect NVIDIA: a sale is allowed.",
    );
    lines.push(`Checking reserve on the control: ${money(analysis.timeline.checkingFloorCents)}.`);
    if (facts?.paycheckDate) {
      lines.push(`Paycheck date: ${formatScenarioDate(facts.paycheckDate)}.`);
    }
    lines.push(`Market shock on the control: ${percent}%.`);
    if (facts?.baseline && percent > 0) {
      const compared = describeTwist(facts.baseline, analysis).sentences.join(" ");
      if (compared) lines.push(`Compared with prices unmarked: ${compared}`);
    }
  }
  return finish(lines);
}

function approvalLine(required: boolean | null): string {
  if (required === true) return "Approval needed before anything moves.";
  if (required === false) return "No approval is required for this proposal. Nothing has moved.";
  return "Not stated";
}

function transactionLines(analysis: FundingAnalysis): string[] {
  const candidate = analysis.candidates.find((item) => item.id === analysis.recommendedCandidateId);
  if (!candidate) return [];
  const costs = publishedCostLines(candidate.costs).filter((line) => line.amountCents > 0);
  const added = costs.reduce((sum, line) => sum + line.amountCents, 0);
  return [
    `Purchase line: ${money(analysis.purchaseAmountCents)}.`,
    ...costs.map((line) => `Added cost, ${line.label}: ${money(line.amountCents)}.`),
    `Total cost of this transaction: ${money(analysis.purchaseAmountCents + added)}.`,
  ];
}

function shownBalances(analysis: FundingAnalysis): string[] {
  const lines: string[] = [];
  for (const node of analysis.nodes) {
    if (node.kind === "checking" || node.kind === "savings") {
      lines.push(`${node.label} shown: ${money(node.balanceCents)}.`);
    } else if (node.kind === "holding") {
      const locked = node.locked ? " Protected, so it is not sold." : "";
      lines.push(`${holdingWithKind(node.label)} shown: ${money(node.balanceCents)}.${locked}`);
    } else if (node.kind === "card") {
      lines.push(cardRoomLine(analysis, node));
    }
  }
  return lines;
}

function cardRoomLine(analysis: FundingAnalysis, node: FundingAnalysis["nodes"][number]): string {
  const candidate = analysis.candidates.find((item) => item.id === analysis.recommendedCandidateId);
  const room = cardRoomAfterCheckout(node, candidate?.flows ?? []);
  if (!room) return `Credit card room shown: ${money(node.balanceCents)}.`;
  return `Credit card room shown: ${money(room.availableCents)} available before the purchase, ${money(room.leftCents)} left after.`;
}

/**
 * Writes Ishayu's Capital Studio view.
 *
 * @param studio - The studio adapter's view. Amounts are integer cents.
 * @param focusSpecId - Spec id of the plan on screen. An unknown id falls back to the recommendation.
 * @returns Lines a model may quote, including snapshot balances and the stress note.
 * Side effects: none.
 */
export function linesFromStudio(studio: StudioView, focusSpecId?: string): string[] {
  const lines = [
    `Persona: ${studio.personaName}. Fictional scenario as of ${studio.asOfLabel}.`,
    studio.question,
    `Goal: ${money(studio.goalCents)}, needed by ${studio.goalDueLabel}.`,
    studio.proposedNote,
    "This is a model. Nothing is approved, funded, or executed.",
  ];
  for (const row of studio.snapshot) {
    const amount = row.amountCents === null ? "not shown as a balance" : money(row.amountCents);
    lines.push(`${row.label}: ${amount}. ${row.note}`);
  }
  lines.push(
    `Spendable cash: ${studio.safeToSpendCents === null ? "not computed" : money(studio.safeToSpendCents)}. Without a sale.`,
  );
  if (studio.narrative) lines.push(plain(studio.narrative));
  if (studio.approvalNote) lines.push(studio.approvalNote);
  if (studio.excludeBorrowing) {
    lines.push("Constraint: do not borrow. The securities line is excluded.");
  }
  if (studio.protection.message) lines.push(plain(studio.protection.message));
  lines.push(plain(studio.stress.note));
  lines.push(
    studio.stress.active
      ? "A 25% drop is applied in this run."
      : "A 25% drop is not applied in this run.",
  );
  const recommended = studio.strategies.find((strategy) => strategy.recommended) ?? null;
  const showing =
    (focusSpecId ? studio.strategies.find((strategy) => strategy.specId === focusSpecId) : null) ??
    recommended;
  if (showing) {
    lines.push(`Showing: ${showing.title}. ${strategyMoney(showing)}`);
    for (const source of showing.sources) {
      lines.push(`Showing source ${source.label}: ${money(source.amountCents)}.`);
    }
    if (showing.borrowing) {
      lines.push(`Showing borrowing: ${showing.borrowing.summary}`);
      lines.push(showing.borrowing.formula);
      lines.push(showing.borrowing.repayment);
    }
  }
  if (recommended && recommended.specId !== showing?.specId) {
    lines.push(`Recommendation: ${recommended.title}. ${strategyMoney(recommended)}`);
  } else if (recommended) {
    lines.push(`Recommendation: ${recommended.title}. ${strategyMoney(recommended)}`);
    for (const source of recommended.sources) {
      lines.push(`Recommended source ${source.label}: ${money(source.amountCents)}.`);
    }
  } else {
    lines.push("No recommendation was published.");
  }
  for (const strategy of studio.strategies) {
    lines.push(`${strategy.title}: ${strategyMoney(strategy)} ${plain(strategy.tradeoff)}`);
  }
  for (const row of studio.rejected) {
    if (row.label.includes(":") || row.label.includes("_")) continue;
    lines.push(`Set aside, ${row.label}: ${plain(row.reason)}`);
  }
  lines.push(plain(studio.borrowingNote));
  return finish(lines);
}

/**
 * Writes a custom sandbox result in the same dollar style as that screen.
 *
 * @param facts - View fields plus the checking and savings the form shows. Amounts are cents.
 * @returns Lines a model may quote. Small amounts under a dollar stay `under $1`.
 * Side effects: none.
 */
export function linesFromCustom(facts: CustomPlanFacts): string[] {
  const lines = [
    `Persona: ${facts.personaName}. Scenario date ${facts.asOfLabel}.`,
    facts.headline,
    facts.recommendation,
    `Diagram target, ${facts.targetLabel}: ${whole(facts.targetCents)}.`,
    "Cost of this plan:",
    ...facts.dueLines.map((line) =>
      line.dueOn
        ? `${line.label}: ${whole(line.cents)}. ${line.dueOn}.`
        : `${line.label}: ${whole(line.cents)}.`,
    ),
    `Net worth shown: ${whole(facts.netWorthCents)}.`,
    facts.checkingCents === null
      ? "Checking was not provided."
      : `Checking shown: ${whole(facts.checkingCents)}.`,
    facts.savingsCents === null
      ? "Savings was not provided."
      : `Savings shown: ${whole(facts.savingsCents)}.`,
    facts.feasible ? "The model covers the bill." : "The model does not cover the bill.",
    facts.shortfallCents === null
      ? "No shortfall was published."
      : `Shortfall: ${whole(facts.shortfallCents)}.`,
    facts.totalCents === null
      ? "No modeled total was published."
      : `Modeled total: ${whole(facts.totalCents)}.`,
    `Mix: ${facts.mixLabel}.`,
    facts.stressActive ? "A 25% drop is applied." : "A 25% drop is not applied.",
    facts.stressNote ?? "No stress comparison was published.",
    ...(facts.calculation
      ? [
          facts.calculation.term,
          facts.calculation.methodNote,
          ...facts.calculation.formulas,
          facts.calculation.repayment,
          ...(facts.calculation.windowNote ? [facts.calculation.windowNote] : []),
        ]
      : []),
    facts.disclaimer,
    "This is a model. Nothing is approved, funded, or executed.",
  ];
  if (facts.addedCosts.length === 0) lines.push("No fee, tax, or interest line was published.");
  for (const cost of facts.addedCosts) {
    lines.push(cost.note ? `${cost.label}. ${cost.note}` : `${cost.label}: ${whole(cost.cents)}.`);
  }
  for (const flow of facts.flows) {
    lines.push(`${flow.label} on ${flow.date}, ${flow.note}: ${whole(flow.amountCents)}.`);
  }
  for (const alternative of facts.alternatives) {
    lines.push(`Set aside, ${alternative.title}: ${alternative.reason}`);
  }
  return finish(lines);
}

function money(amount: number): string {
  return formatUsd(cents(amount)).replace(/\.00$/, "");
}

/** Drops trailing `.00`, old merchant copy, and instrument codes. */
function scrub(text: string): string {
  return text
    .replaceAll(WITHHELD_MERCHANT, "BJ's Restaurant & Brewhouse")
    .replaceAll("SCN-A", "Index fund, lot A (stock)")
    .replaceAll("SCN-B", "Tech stock, lot B (stock)")
    .replace(/US_EQUITY:NVDA/g, "NVIDIA")
    .replace(/US_EQUITY:[A-Z0-9.-]+/g, "a holding")
    .replace(/\bexisting-line\b/g, "securities line")
    .replace(/\bproperty-equity-not-spendable\b/g, "")
    .replace(/\bPOLICY_[A-Z0-9_]+\b/g, "")
    .replace(/\bnever_sell\b/g, "protected")
    .replace(/\$([0-9,]+)\.00\b/g, "$$$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function finish(lines: string[]): string[] {
  return lines.map((line) => scrub(line)).filter((line) => line.length > 0);
}

/** Turns a raw cent phrase into dollars and drops a trailing engine code. */
function plain(text: string): string {
  return text
    .replace(/(\d[\d,]*) cents/g, (_, amount: string) => {
      const value = Number(amount.replace(/,/g, ""));
      if (!Number.isSafeInteger(value)) return `${amount} cents`;
      return formatUsd(cents(value));
    })
    .replace(/\s+[a-z0-9]+(?:-[a-z0-9]+){2,}\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function strategyMoney(strategy: StudioStrategy): string {
  const cost =
    strategy.costCents === null
      ? "no modeled cost published"
      : `modeled cost ${money(strategy.costCents)}`;
  const tax =
    strategy.taxCents === null
      ? "illustrative tax not published"
      : `illustrative tax ${money(strategy.taxCents)}`;
  const interest =
    strategy.interestCents === null
      ? "illustrative interest not published"
      : `illustrative interest ${money(strategy.interestCents)}`;
  const cover = strategy.funded
    ? "Covers the goal in the model."
    : "Does not cover the goal in the model.";
  return `${cover} ${cost}. ${tax}. ${interest}. Fees are not published as a separate line.`;
}

/** Matches the custom sandbox screen: nearest dollar, or `under $1`. */
function whole(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents)) return "—";
  const negative = amountCents < 0;
  const abs = Math.abs(amountCents);
  if (abs > 0 && abs < 50) return negative ? "-under $1" : "under $1";
  const dollars = Math.floor((abs + 50) / 100);
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${grouped}`;
}
