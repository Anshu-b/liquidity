/**
 * @module
 * Read-only adapter from Jordan's committed seed to the Capital Studio view.
 *
 * Calls `optimizeFunding`, `summarizeFundingPlanSales`, `quoteExistingDraw`,
 * `assessSafeToSpend`, `estimatePropertyValue`, `buildPortfolioBreakdown`, and
 * `enumerateFundingSources`. It does not invent a cost, change those functions,
 * or persist a policy.
 */
import type { AssetPolicy, FundingAction, FundingPlan } from "@/lib/contracts";
import {
  annualRate,
  assetPolicySchema,
  canonicalInstrumentKey,
  cents,
  formatUsd,
} from "@/lib/contracts";
import type { UnitRatio } from "@/lib/contracts";
import { jordanPersona } from "@/lib/demo/personas";
import { formatAnnualRate } from "@/components/landing/format";
import { fundingMixTitle, plainHoldingName } from "@/components/jeronimo/state/plainCopy";
import type { CapitalStudioRequest } from "@/lib/demo/capitalStudio/schema";
import type {
  StudioBorrowing,
  StudioDiagramNode,
  StudioInvestmentMark,
  StudioLotRow,
  StudioSource,
  StudioSourceKind,
  StudioStrategy,
  StudioView,
} from "@/lib/demo/capitalStudio/types";
import {
  applyRatioFloor,
  assessSafeToSpend,
  buildPortfolioBreakdown,
  DEFAULT_COST_ASSUMPTIONS,
  enumerateFundingSources,
  estimatePropertyValue,
  optimizeFunding,
  quoteExistingDraw,
  simpleInterestCents,
  summarizeFundingPlanSales,
  type OptimizeInput,
} from "@/lib/finance";
import { normalizeSnapshot } from "@/lib/finance/snapshot";

const CREATED_AT = "2026-10-24T00:00:00.000Z";
const QUESTION =
  "What's the smartest way to pay $40,000 of tuition without unnecessarily selling investments, paying excessive taxes, or taking on financial risk?";

const SPEC_IDS = [
  "checking-then-savings-protected",
  "cash-crypto-and-lots",
  "cash-and-tax-lot-sale",
  "sale-highest-tax-lot",
  "existing-line-and-cash",
  "hybrid-cash-sale-line",
  "hybrid-cash-line",
  "savings-then-checking",
  "checking-then-savings",
  "existing-line",
  "early-card-pay",
].sort((left, right) => right.length - left.length);

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** A successful view, or a plain error the route can return as 400. */
export type AnalyzeResult = { ok: true; studio: StudioView } | { ok: false; error: string };

/**
 * Prices Jordan's $40,000 purchase for the studio.
 *
 * @param request - Optional locks and a 0 or -25 shock. Omitted fields are the default run.
 * @returns The view model. `ok: false` when a symbol is not one of Jordan's holdings.
 *   Costs are `estimatedCostCents` from `optimizeFunding`. An infeasible plan has `funded: false`.
 * Side effects: none.
 */
export function analyzeCapitalStudio(request: CapitalStudioRequest = {}): AnalyzeResult {
  const symbols = unique(request.protectedSymbols ?? []);
  const policies: AssetPolicy[] = [];
  for (const symbol of symbols) {
    const policy = policyFor(symbol);
    if (!policy) {
      return { ok: false, error: `${symbol} is not a holding in this scenario.` };
    }
    policies.push(policy);
  }
  const shock = request.marketShockPct === -25;
  const excludeBorrowing = request.excludeBorrowing === true;
  const displayed = run(policies, shock, excludeBorrowing);
  const unstressed = shock ? run(policies, false, excludeBorrowing) : displayed;
  const unlocked = policies.length > 0 ? run([], shock, excludeBorrowing) : displayed;
  const requestId = request.requestId ?? "capital-studio";
  return {
    ok: true,
    studio: present({
      requestId,
      displayed,
      unstressed,
      unlocked,
      policies,
      symbols,
      shock,
      excludeBorrowing,
    }),
  };
}

interface EngineRun {
  input: OptimizeInput;
  decision: ReturnType<typeof optimizeFunding>;
  snapshot: ReturnType<typeof normalizeSnapshot>;
}

function run(
  policies: readonly AssetPolicy[],
  shock: boolean,
  excludeBorrowing: boolean,
): EngineRun {
  const input = jordanInput(policies, shock, excludeBorrowing);
  const decision = optimizeFunding(input);
  return { input, decision, snapshot: normalizeSnapshot(input) };
}

function jordanInput(
  policies: readonly AssetPolicy[],
  shock: boolean,
  excludeBorrowing = false,
): OptimizeInput {
  return {
    asOfDate: jordanPersona.asOfDate,
    horizonDays: 60,
    accounts: jordanPersona.accounts,
    obligations: jordanPersona.obligations,
    inflows: jordanPersona.inflows,
    policy: excludeBorrowing
      ? { ...jordanPersona.policy, allowBorrowing: false }
      : jordanPersona.policy,
    transactions: jordanPersona.transactions,
    holdings: jordanPersona.holdings,
    properties: jordanPersona.properties,
    hypotheticalFacilities: jordanPersona.hypotheticalFacilities,
    obligationIds: jordanPersona.obligations
      .filter((obligation) => obligation.status !== "paid")
      .map((obligation) => obligation.id),
    createdAt: CREATED_AT,
    ...(policies.length > 0 ? { assetPolicies: policies } : {}),
    ...(shock ? { stressMarketDrop: 0.25 } : {}),
  };
}

function present(input: {
  requestId: string;
  displayed: EngineRun;
  unstressed: EngineRun;
  unlocked: EngineRun;
  policies: readonly AssetPolicy[];
  symbols: readonly string[];
  shock: boolean;
  excludeBorrowing: boolean;
}): StudioView {
  const goal = purchaseGoal();
  const unstressedBySpec = new Map(
    input.unstressed.decision.candidates.map((plan) => [specIdOf(plan.id), signature(plan)]),
  );
  const collateral = collateralQuote();
  const strategies = input.displayed.decision.candidates.map((plan) =>
    toStrategy(plan, input.displayed, goal, unstressedBySpec, input.shock, collateral),
  );
  const featured = strategies.filter((strategy) => strategy.funded).slice(0, 3);
  const safe = assessSafeToSpend(input.displayed.input);
  const property = jordanPersona.properties[0]
    ? estimatePropertyValue(jordanPersona.properties[0])
    : null;
  const heloc = input.displayed.decision.excludedInstruments.find((row) =>
    row.id.includes("heloc"),
  );
  const home = input.displayed.decision.excludedInstruments.find((row) => row.id.includes("home"));
  const winnerChanged =
    signature(input.unstressed.decision.plan) !== signature(input.displayed.decision.plan);
  const unlockedChanged =
    signature(input.unlocked.decision.plan) !== signature(input.displayed.decision.plan);
  const book = portfolioBook(input.policies);
  const lots = lotRows(input.displayed);
  const investments = investmentMarks();
  const lineAccount = jordanPersona.accounts.find((account) => account.kind === "line_of_credit");
  const lineBalance = input.shock
    ? collateral.capacityAfterCents
    : (lineAccount?.availableCreditCents ?? collateral.capacityBeforeCents);
  const diagram = diagramNodes(
    input.shock,
    input.excludeBorrowing,
    input.symbols,
    property?.equityCents ?? 0,
    lineBalance,
  );
  const narrative = narrativeFor({
    strategies,
    shock: input.shock,
    symbols: input.symbols,
    excludeBorrowing: input.excludeBorrowing,
    unlockedSpec: specIdOf(input.unlocked.decision.plan.id),
    unlockedChanged,
    safeToSpendCents: safe.amountCents,
    capacityBeforeCents: collateral.capacityBeforeCents,
    capacityAfterCents: collateral.capacityAfterCents,
    investments,
  });

  return {
    requestId: input.requestId,
    question: QUESTION,
    personaName: jordanPersona.displayName,
    asOfLabel: formatScenarioDate(jordanPersona.asOfDate),
    goalCents: goal,
    goalDueLabel: formatScenarioDate(purchaseDue()),
    proposedNote: "Proposed funding. Nothing is sold, borrowed, or transferred.",
    narrative,
    approvalNote: approvalLine(strategies),
    excludeBorrowing: input.excludeBorrowing,
    diagram,
    snapshot: snapshotRows(
      property?.equityCents ?? null,
      input.shock,
      collateral.capacityBeforeCents,
      collateral.capacityAfterCents,
    ),
    safeToSpendCents: safe.amountCents,
    safeToSpendNote:
      safe.amountCents === null
        ? "Cash above reserves was not computed because verified checking data is missing."
        : "Cash above the checking and savings reserves. It is not those balances.",
    helocDisclosure: heloc?.reason ?? "Not an existing facility—requires application",
    property: {
      valueCents: property?.estimatedValueCents ?? null,
      equityCents: property?.equityCents ?? null,
      note:
        property?.caution ?? "Property equity is wealth in the scenario. It is not spendable cash.",
    },
    strategies,
    featuredSpecIds: featured.map((strategy) => strategy.specId),
    lots,
    stress: {
      active: input.shock,
      outcome: input.shock ? (winnerChanged ? "reranked" : "informational") : "off",
      securitiesBeforeCents: collateral.securitiesBeforeCents,
      securitiesAfterCents: collateral.securitiesAfterCents,
      capacityBeforeCents: collateral.capacityBeforeCents,
      capacityAfterCents: collateral.capacityAfterCents,
      investments,
      note: stressNote(input.shock, winnerChanged, collateral, strategies, investments),
    },
    protection: {
      symbols: [...input.symbols],
      recommendedChanged: input.policies.length > 0 && unlockedChanged,
      message: protectionMessage(input.symbols, input.unlocked, input.displayed, unlockedChanged),
    },
    rejected: rejectedRows(input.displayed, strategies, home?.reason),
    borrowingNote: borrowingNote(collateral),
    concentrationNote: concentrationNote(book),
    volatilityNote:
      "This scenario has no price history, so a volatility percentage is not shown. Crypto is still the sale that can move the most before the cash arrives.",
    provenance: [
      "Balances and marks are the fictional scenario as of October 24, 2026.",
      "Costs are the funding engine's modeled cash cost. The tax line is an illustration, not tax advice.",
      "No bank, brokerage, or lender connection was used for this screen.",
      "CREAO, Capital One Nessie, Alpaca, and Claude are not connected for this screen.",
      "Nothing on this screen is executed.",
    ],
    holdings: jordanPersona.holdings.map((holding) => ({
      symbol: holding.symbol,
      label: holdingLabel(holding.symbol, holding.assetKind === "crypto" ? "crypto" : "security"),
      amountCents: holding.estimatedMarketValueCents,
    })),
  };
}

function toStrategy(
  plan: FundingPlan,
  run: EngineRun,
  goal: number,
  unstressedBySpec: ReadonlyMap<string, string>,
  shock: boolean,
  collateral: CollateralQuote,
): StudioStrategy {
  const summary = summarizeFundingPlanSales(run.snapshot, plan);
  const taxByLot = new Map((summary?.lots ?? []).map((lot) => [lot.lotId, lot]));
  const raised = plan.actions.reduce((sum, action) => sum + action.amountCents, 0);
  const shortfall = Math.max(0, goal - raised);
  const funded =
    plan.status !== "infeasible" && plan.estimatedCostCents !== null && shortfall === 0;
  const specId = specIdOf(plan.id);
  const unchanged = unstressedBySpec.get(specId) === signature(plan);
  const borrows = plan.actions.some(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  const tax = plan.costBreakdown.capital_gains_tax;
  const interest = plan.costBreakdown.loan_interest;
  const taxCents = tax === undefined ? null : tax;
  const interestCents = interest === undefined ? null : interest;
  const sources = plan.actions.map((action) =>
    toSource(action, taxByLot.get(action.sourceId) ?? null, shock, collateral),
  );
  return {
    id: plan.id,
    specId,
    recommended: plan.id === run.decision.plan.id,
    funded,
    status: plan.status,
    costCents: plan.estimatedCostCents,
    taxCents,
    interestCents,
    title: fundingMixTitle(
      plan.actions.map((action) => {
        const kind = kindFor(action);
        return { label: sourceLabel(action, symbolFor(action.sourceId), kind) };
      }),
    ),
    tradeoff: tradeoff(plan, funded, plan.id === run.decision.plan.id),
    explanation: cardExplanation(sources, taxCents, interestCents),
    sources,
    raisedCents: raised,
    shortfallCents: shortfall,
    unchangedUnderStress: shock && unchanged,
    riskierUnderStress: shock && borrows && funded,
    borrowing: borrows ? borrowingTerms(plan) : null,
  };
}

/**
 * Prices one draw the way `estimateCashCost` does: simple interest on the
 * principal for `repaymentMonths × 30` days. It does not invent a payoff.
 *
 * @param plan - A candidate that draws an existing line. Interest is integer cents.
 * @returns The term, the equation, and the repayment fact. Null when the draw
 *   has no APR or the published interest is not the simple-interest result.
 * Side effects: none.
 */
function borrowingTerms(plan: FundingPlan): StudioBorrowing | null {
  const interest = plan.costBreakdown.loan_interest;
  if (interest === undefined) return null;
  const draws = plan.actions.filter(
    (action) => action.kind === "existing_credit_line" || action.kind === "existing_heloc",
  );
  const principal = draws.reduce((sum, action) => sum + action.amountCents, 0);
  const account = jordanPersona.accounts.find((row) => row.id === draws[0]?.sourceId);
  if (principal <= 0 || account?.apr === undefined) return null;
  const months = DEFAULT_COST_ASSUMPTIONS.defaultRepaymentMonths;
  const days = months * DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth;
  const priced = simpleInterestCents(cents(principal), annualRate(account.apr), days);
  if (priced !== interest) return null;
  const rateLabel = formatAnnualRate(account.apr);
  const variable = account.creditTerms?.rateVariability === "variable";
  const stipend = jordanPersona.inflows.find((inflow) => inflow.verified);
  const stipendSentence = stipend
    ? ` It does not apply the ${stipend.title.toLowerCase()} on ${formatScenarioDate(stipend.expectedOn)}.`
    : "";
  return {
    principalCents: principal,
    annualRate: account.apr,
    days,
    months,
    interestCents: interest,
    summary: `${days} days (about ${months} months). Simple interest at ${rateLabel} APR, not compound. No repayment is scheduled.`,
    formula: `${wholeUsd(principal)} × ${rateLabel} APR × ${days}/365 = ${formatUsd(cents(interest))}. Simple interest, not compound, rounded to the cent.${variable ? ` The ${rateLabel} is the line's stated APR, held flat for this comparison. The line is variable, so this is not a locked rate.` : ""}`,
    repayment: `The engine does not schedule a repayment of this draw.${stipendSentence} It does not use a monthly payment or a lump sum at day ${days}. Those ${days} days are only the interest window: ${months} months of ${DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth} days.`,
  };
}

function toSource(
  action: FundingAction,
  lot: {
    estimatedTaxCents: number | null;
    realizedGainCents: number | null;
    longTerm: boolean | null;
  } | null,
  shock: boolean,
  collateral: CollateralQuote,
): StudioSource {
  const kind = kindFor(action);
  const symbol = symbolFor(action.sourceId);
  const label = sourceLabel(action, symbol, kind);
  return {
    id: action.id,
    sourceId: action.sourceId,
    symbol,
    label,
    kind,
    context: sourceContext(action, kind, lot, shock, collateral),
    amountCents: action.amountCents,
    settlesOn: action.expectedSettlementOn,
    settlement: settlementLabel(action),
    taxCents: lot?.estimatedTaxCents ?? null,
    gainCents: lot?.realizedGainCents ?? null,
    longTerm: lot?.longTerm ?? null,
    risks: risksFor(kind),
  };
}

/**
 * @param strategies - This run, in engine order. Costs are integer cents.
 * @returns The footer sentence. It does not say the tuition was paid.
 * Side effects: none.
 */
function approvalLine(strategies: readonly StudioStrategy[]): string {
  const funded = strategies.filter((strategy) => strategy.funded);
  const needsApproval =
    funded.length > 0 && funded.every((strategy) => strategy.status === "needs_approval");
  return needsApproval
    ? "Every plan needs approval. Nothing on this screen pays the tuition."
    : "Nothing on this screen pays the tuition.";
}

function narrativeFor(input: {
  strategies: readonly StudioStrategy[];
  shock: boolean;
  symbols: readonly string[];
  excludeBorrowing: boolean;
  unlockedSpec: string;
  unlockedChanged: boolean;
  safeToSpendCents: number | null;
  capacityBeforeCents: number;
  capacityAfterCents: number;
  investments: readonly StudioInvestmentMark[];
}): string {
  const winner = input.strategies.find((strategy) => strategy.recommended);
  if (!winner?.funded || winner.costCents === null) {
    return "No mix covers the $40,000 goal with these constraints.";
  }
  if (
    input.shock &&
    input.symbols.length > 0 &&
    input.unlockedChanged &&
    winner.specId === "existing-line" &&
    input.unlockedSpec !== "existing-line"
  ) {
    const names = input.symbols.map((symbol) => plainHoldingName(symbol)).join(", ");
    return `Protecting ${names} blocks that sale, so the plan goes back to the securities line at ${formatUsd(cents(winner.costCents))}.`;
  }
  if (input.shock) {
    const switched = dropSwitchLine(winner, input.strategies, input.investments);
    if (switched) return switched;
  }
  if (input.excludeBorrowing) return borrowingOffLine(winner, input.symbols);
  const why = whyTheLoanWins(input.strategies, input.safeToSpendCents);
  if (why && winner.specId === "existing-line") return why;
  return winner.tradeoff;
}

function whyTheLoanWins(
  strategies: readonly StudioStrategy[],
  safeToSpendCents: number | null,
): string | null {
  const line = strategies.find((strategy) => strategy.specId === "existing-line");
  const sale = strategies.find((strategy) => strategy.specId === "cash-and-tax-lot-sale");
  const blend = strategies.find((strategy) => strategy.specId === "hybrid-cash-sale-line");
  if (!line?.funded || line.interestCents === null) return null;
  if (!sale?.funded || sale.taxCents === null) return null;
  if (!blend?.funded || blend.costCents === null) return null;
  const draw = line.sources
    .filter((source) => source.kind === "credit")
    .reduce((sum, source) => sum + source.amountCents, 0);
  const days =
    DEFAULT_COST_ASSUMPTIONS.defaultRepaymentMonths *
    DEFAULT_COST_ASSUMPTIONS.daysPerRepaymentMonth;
  const stockSale =
    sale.sources.length > 0 && sale.sources.every((source) => source.kind === "security");
  const shortTerm =
    sale.sources.length > 0 && sale.sources.every((source) => source.longTerm === false);
  const saleWords = stockSale
    ? shortTerm
      ? `Selling stock would trigger ${formatUsd(cents(sale.taxCents))} in short-term capital gains tax`
      : `Selling stock would cost ${formatUsd(cents(sale.costCents ?? sale.taxCents))}`
    : `The next sale costs ${formatUsd(cents(sale.costCents ?? sale.taxCents))}`;
  const cash =
    safeToSpendCents === 0
      ? "Checking and savings are reserves, so cash is not used."
      : safeToSpendCents === null
        ? "Cash above reserves was not computed."
        : `Cash above reserves is ${wholeUsd(safeToSpendCents)}.`;
  return `Why the loan wins: borrowing ${wholeUsd(draw)} for ${days} days costs ${formatUsd(cents(line.interestCents))} in interest. ${saleWords}, and a blend costs ${formatUsd(cents(blend.costCents))}. ${cash}`;
}

function borrowingOffLine(winner: StudioStrategy, symbols: readonly string[]): string {
  const sold = winner.sources.filter(
    (source) => source.kind === "security" || source.kind === "crypto",
  );
  const label = sold.map((source) => source.label).join(" and ") || winner.title;
  const shortTerm = sold.length > 0 && sold.every((source) => source.longTerm === false);
  const tax =
    winner.taxCents === null
      ? "Illustrative tax was not published."
      : `Illustrative ${shortTerm ? "short-term " : ""}tax is ${formatUsd(cents(winner.taxCents))}.`;
  const locked =
    symbols.length > 0
      ? ` ${symbols.map((symbol) => plainHoldingName(symbol)).join(", ")} stays protected.`
      : "";
  return `Borrowing is off, so the securities line is excluded.${locked} The top pick sells ${label}. ${tax}`;
}

function diagramNodes(
  shock: boolean,
  excludeBorrowing: boolean,
  symbols: readonly string[],
  equityCents: number,
  lineCents: number,
): StudioDiagramNode[] {
  const marks = lotMarkCents(shock);
  const locked = new Set(symbols.map((symbol) => symbol.toUpperCase()));
  const nodes: StudioDiagramNode[] = [];
  for (const account of jordanPersona.accounts) {
    if (account.kind === "checking" && account.balanceCents !== undefined) {
      nodes.push({
        id: account.id,
        label: "Checking",
        kind: "checking",
        balanceCents: account.balanceCents,
        idleReason: "reserve stays put",
        symbol: null,
      });
    } else if (account.kind === "savings" && account.balanceCents !== undefined) {
      nodes.push({
        id: account.id,
        label: "Savings",
        kind: "savings",
        balanceCents: account.balanceCents,
        idleReason: "reserve stays put",
        symbol: null,
      });
    }
  }
  for (const holding of jordanPersona.holdings) {
    const kind = holding.assetKind === "crypto" ? "crypto" : "security";
    for (const lot of holding.lots) {
      nodes.push({
        id: lot.id,
        label: holdingLabel(holding.symbol, kind),
        kind,
        balanceCents: marks.get(lot.id) ?? holding.estimatedMarketValueCents,
        idleReason: locked.has(holding.symbol.toUpperCase()) ? "protected" : "not used",
        symbol: holding.symbol,
      });
    }
  }
  const line = jordanPersona.accounts.find((account) => account.kind === "line_of_credit");
  if (line) {
    nodes.push({
      id: line.id,
      label: "Securities line",
      kind: "credit",
      balanceCents: lineCents,
      idleReason: excludeBorrowing ? "borrowing is off" : "not used",
      symbol: null,
    });
  }
  const home = jordanPersona.properties[0];
  if (home) {
    nodes.push({
      id: home.id,
      label: "Home equity",
      kind: "equity",
      balanceCents: equityCents,
      idleReason: "not used",
      symbol: null,
    });
  }
  return nodes;
}

/**
 * Calm and shocked marks for every sellable lot.
 *
 * The after mark is the same haircut `listSellableLots` uses: unit price times
 * `0.75`, rounded half away from zero, then times the lot quantity. Amounts are
 * integer cents. A lot the engine will not sell is omitted.
 *
 * @returns One row per lot, in seed order.
 * Side effects: none.
 */
function investmentMarks(): StudioInvestmentMark[] {
  const before = lotMarkCents(false);
  const after = lotMarkCents(true);
  const rows: StudioInvestmentMark[] = [];
  for (const holding of jordanPersona.holdings) {
    const kind = holding.assetKind === "crypto" ? "crypto" : "security";
    for (const lot of holding.lots) {
      const calm = before.get(lot.id);
      const stressed = after.get(lot.id);
      if (calm === undefined || stressed === undefined) continue;
      rows.push({
        id: lot.id,
        label: holdingLabel(holding.symbol, kind),
        beforeCents: calm,
        afterCents: stressed,
      });
    }
  }
  return rows;
}

function lotMarkCents(shock: boolean): Map<string, number> {
  const listed = enumerateFundingSources(jordanInput([], shock, false));
  const marks = new Map<string, number>();
  for (const source of listed.sources) {
    if (source.kind === "sell_security" || source.kind === "sell_crypto") {
      marks.set(source.id, source.availableCents);
    }
  }
  return marks;
}

/**
 * @param amount - Integer cents.
 * @returns Dollars with a trailing `.00` removed. Non-zero cents stay.
 * Side effects: none.
 */
function wholeUsd(amount: number): string {
  const text = formatUsd(cents(amount));
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}

function tradeoff(plan: FundingPlan, funded: boolean, winner: boolean): string {
  if (!funded || plan.estimatedCostCents === null) {
    return "This mix does not raise the full goal. It is not a funded plan.";
  }
  const tax = plan.costBreakdown.capital_gains_tax ?? 0;
  const interest = plan.costBreakdown.loan_interest ?? 0;
  const crypto = sumKind(plan, "sell_crypto");
  const stock = sumKind(plan, "sell_security");
  const draw = sumKind(plan, "existing_credit_line") + sumKind(plan, "existing_heloc");
  const taxLine =
    tax > 0
      ? `Illustrative tax is ${formatUsd(cents(tax))}, already included in the cost.`
      : stock + crypto > 0
        ? "Illustrative tax is $0. A loss is not a cash refund."
        : "";
  if (crypto > 0 && draw === 0) {
    const lead = winner
      ? "Lowest modeled cost among the mixes that fund the goal."
      : "Sells crypto as well as stock.";
    return `${lead} ${taxLine} Crypto can move before settlement, so a lower cost is not a safer mix.`;
  }
  if (stock > 0 && crypto === 0 && draw === 0) {
    const lead = winner
      ? "Lowest modeled cost in this run. It does not borrow or sell crypto."
      : "Keeps the crypto and does not borrow. The cost is higher because more stock is sold.";
    return `${lead} ${taxLine}`;
  }
  if (draw > 0 && stock > 0) {
    return `Borrows ${wholeUsd(draw)} and sells ${wholeUsd(stock)} of stock. ${formatUsd(cents(interest))} is interest that would still be owed. ${taxLine} Collateral can be pressured if markets fall.`;
  }
  if (draw > 0) {
    return `Borrows ${wholeUsd(draw)} instead of selling investments. ${formatUsd(cents(interest))} is interest that would still be owed. The rate can change, and a market drop can tighten the line.`;
  }
  return `Modeled cash cost is ${formatUsd(cents(plan.estimatedCostCents))}. ${taxLine}`.trim();
}

function sourceContext(
  action: FundingAction,
  kind: StudioSourceKind,
  lot: { estimatedTaxCents: number | null } | null,
  shock: boolean,
  collateral: CollateralQuote,
): string | null {
  if (kind === "credit") {
    const line = jordanPersona.accounts.find((account) => account.id === action.sourceId);
    const room = wholeUsd(shock ? collateral.capacityAfterCents : collateral.capacityBeforeCents);
    const rate = line?.apr === undefined ? null : formatAnnualRate(line.apr);
    return rate === null ? `Room ${room}` : `Borrowed at ${rate} · room ${room}`;
  }
  if ((kind === "security" || kind === "crypto") && lot && lot.estimatedTaxCents !== null) {
    return `Illustrative tax ${formatUsd(cents(lot.estimatedTaxCents))}`;
  }
  return null;
}

function kindFor(action: FundingAction): StudioSourceKind {
  switch (action.kind) {
    case "checking_cash":
      return "checking";
    case "savings_transfer":
      return "savings";
    case "sell_crypto":
      return "crypto";
    case "sell_security":
      return "security";
    default:
      return "credit";
  }
}

function symbolFor(sourceId: string): string | null {
  for (const holding of jordanPersona.holdings) {
    if (holding.lots.some((lot) => lot.id === sourceId) || holding.id === sourceId) {
      return holding.symbol;
    }
  }
  return null;
}

function sourceLabel(action: FundingAction, symbol: string | null, kind: StudioSourceKind): string {
  if (symbol) return holdingLabel(symbol, kind);
  if (kind === "checking") return "Checking";
  if (kind === "savings") return "Savings";
  if (kind === "credit") return "Securities line";
  return action.sourceId;
}

function holdingLabel(symbol: string, kind: StudioSourceKind | "security" | "crypto"): string {
  return plainHoldingName(symbol, kind === "crypto" ? "crypto" : "security");
}

function settlementLabel(action: FundingAction): string {
  if (action.kind === "checking_cash" && action.expectedSettlementOn === jordanPersona.asOfDate) {
    return "Available on the scenario date. No sale and no wait.";
  }
  return `Would settle ${formatScenarioDate(action.expectedSettlementOn)}. This is a proposal, not a completed transfer.`;
}

function risksFor(kind: StudioSourceKind): string[] {
  switch (kind) {
    case "checking":
      return ["The checking reserve stays in place. This slice has no tax."];
    case "savings":
      return ["The savings reserve stays in place. This slice has no tax."];
    case "crypto":
      return [
        "The price can move before this settles.",
        "Crypto is not collateral for the securities line.",
      ];
    case "security":
      return ["Selling shares can create tax. A concentrated sale leaves a less diversified book."];
    case "credit":
      return [
        "Interest would still be owed, and the rate can change.",
        "A drop in the pledged stocks can tighten what the line will support.",
      ];
  }
}

function stressNote(
  shock: boolean,
  reranked: boolean,
  collateral: CollateralQuote,
  strategies: readonly StudioStrategy[],
  investments: readonly StudioInvestmentMark[],
): string {
  const before = wholeUsd(collateral.capacityBeforeCents);
  const after = wholeUsd(collateral.capacityAfterCents);
  const pledged = `Pledged stocks ${wholeUsd(collateral.securitiesBeforeCents)} before, ${wholeUsd(collateral.securitiesAfterCents)} after a 25% drop. Borrowing room is the lower of the credit limit and half those stocks, rounded down: ${before} before, ${after} after.`;
  const lots = markSentence(investments);
  if (!shock) {
    return `Today's marks are in the ranking. ${pledged} That drop is not applied until you turn it on. ${lots}`;
  }
  const borrowing = strategies.filter((strategy) => strategy.riskierUnderStress);
  const blocked = borrowing.length === 0;
  const borrowLine = blocked
    ? "No borrowing mix is in the funded set under this drop."
    : "Borrowing mixes that still fund the goal are riskier because that room is smaller. They are not marked as failed when the engine still funds them.";
  const ranking = reranked
    ? "The engine reran on these marks. Its lowest-cost mix changed."
    : "The engine reran on these marks. Its lowest-cost mix is the same.";
  return `${lots} ${pledged} ${ranking} ${borrowLine}`;
}

/**
 * @param marks - Each investment's calm and shocked marks, in cents.
 * @returns One sentence of before and after dollars. Empty when there are no lots.
 * Side effects: none.
 */
function markSentence(marks: readonly StudioInvestmentMark[]): string {
  if (marks.length === 0) return "";
  const body = marks
    .map(
      (mark) =>
        `${mark.label} ${wholeUsd(mark.beforeCents)} before, ${wholeUsd(mark.afterCents)} after`,
    )
    .join(". ");
  return `${body}.`;
}

/**
 * Why the stressed run's sale beat the loan, from that plan's lots.
 *
 * @param winner - The engine's funded recommendation.
 * @param strategies - This run, including the securities line when it still funds.
 * @param investments - Calm and shocked marks for each lot, in cents.
 * @returns The sentence, or null when the winner is not a sale the marks can explain.
 * Side effects: none.
 */
function dropSwitchLine(
  winner: StudioStrategy,
  strategies: readonly StudioStrategy[],
  investments: readonly StudioInvestmentMark[],
): string | null {
  const sold = winner.sources.filter(
    (source) => (source.kind === "security" || source.kind === "crypto") && source.amountCents > 0,
  );
  const source = sold.length === 1 ? sold[0] : null;
  if (!source || winner.taxCents === null || winner.costCents === null) return null;
  const basis = lotBasisCents(source.sourceId);
  const mark = investments.find((row) => row.id === source.sourceId);
  if (basis === null || !mark) return null;
  const worthLess = mark.afterCents < basis;
  const worth = worthLess
    ? `${source.label} is worth ${wholeUsd(mark.afterCents)}, less than the ${wholeUsd(basis)} cost basis`
    : `${source.label} is worth ${wholeUsd(mark.afterCents)} against a ${wholeUsd(basis)} cost basis`;
  const tax =
    winner.taxCents === 0
      ? `selling ${wholeUsd(source.amountCents)} of it has no capital-gains tax (${formatUsd(cents(0))})`
      : `selling ${wholeUsd(source.amountCents)} of it costs ${formatUsd(cents(winner.taxCents))} in ${source.longTerm === false ? "short-term " : ""}capital-gains tax`;
  const line = strategies.find(
    (strategy) => strategy.specId === "existing-line" && strategy.funded,
  );
  const beats =
    line?.interestCents != null && line.interestCents > winner.costCents
      ? ` That beats the loan's ${formatUsd(cents(line.interestCents))} interest.`
      : "";
  const hint = line ? ` Protect ${source.label} to keep it, and the loan comes back.` : "";
  return `After the drop, ${worth}, ${worthLess ? "so" : "and"} ${tax}.${beats}${hint}`;
}

/**
 * @param sources - The plan's slices. Amounts are integer cents.
 * @param taxCents - Illustrative tax for the plan. Null when it does not sell.
 * @param interestCents - Illustrative interest. Null when it does not borrow.
 * @returns The card line. Empty for a loan-only plan.
 * Side effects: none.
 */
function cardExplanation(
  sources: readonly StudioSource[],
  taxCents: number | null,
  interestCents: number | null,
): string {
  const sales = sources.filter(
    (source) => (source.kind === "security" || source.kind === "crypto") && source.amountCents > 0,
  );
  const draws = sources.filter((source) => source.kind === "credit" && source.amountCents > 0);
  const sold = sales.reduce((sum, source) => sum + source.amountCents, 0);
  const borrowed = draws.reduce((sum, source) => sum + source.amountCents, 0);
  const names = sales.map((source) => source.label).join(" and ");
  const shortTerm = sales.length > 0 && sales.every((source) => source.longTerm === false);
  if (borrowed > 0 && sold > 0 && interestCents !== null && taxCents !== null) {
    return `Borrows ${wholeUsd(borrowed)} and sells ${wholeUsd(sold)} of ${names}. Interest ${formatUsd(cents(interestCents))}. Tax ${formatUsd(cents(taxCents))}.`;
  }
  if (sold > 0 && borrowed === 0 && taxCents !== null && taxCents > 0) {
    return `${shortTerm ? "Short-term capital gains tax" : "Capital gains tax"} on selling ${wholeUsd(sold)} of ${names}.`;
  }
  if (sold > 0 && borrowed === 0 && taxCents === 0) {
    return `Selling ${wholeUsd(sold)} of ${names}. No capital-gains tax (${formatUsd(cents(0))}).`;
  }
  return "";
}

/**
 * @param lotId - Lot id from a sale action.
 * @returns Remaining cost basis in cents, or null when the lot is not in the seed.
 * Side effects: none.
 */
function lotBasisCents(lotId: string): number | null {
  for (const holding of jordanPersona.holdings) {
    const lot = holding.lots.find((row) => row.id === lotId);
    if (lot) return lot.remainingCostBasisCents;
  }
  return null;
}

function protectionMessage(
  symbols: readonly string[],
  unlocked: EngineRun,
  displayed: EngineRun,
  changed: boolean,
): string | null {
  if (symbols.length === 0) return null;
  const names = symbols.map((symbol) => plainHoldingName(symbol)).join(", ");
  const used = new Set(symbolsIn(unlocked.decision.plan));
  const inWinner = symbols.filter((symbol) => used.has(symbol));
  const cost = displayed.decision.plan.estimatedCostCents;
  const costLabel = cost === null ? "no published cost" : formatUsd(cents(cost));
  if (!changed && inWinner.length === 0) {
    return `${names} was not in the recommended mix. Locking it leaves that proposal and its cost unchanged.`;
  }
  if (!changed) {
    return `${names} is locked. The recommended mix and its cost did not change.`;
  }
  if (inWinner.length === 0) {
    return `${names} was not in the recommended mix. Other options changed, and the recommendation is now ${costLabel}.`;
  }
  return `${inWinner.map((symbol) => plainHoldingName(symbol)).join(", ")} was in the recommended mix and is now locked. The optimizer ran again. The new recommendation costs ${costLabel}.`;
}

function symbolsIn(plan: FundingPlan): string[] {
  return plan.actions
    .map((action) => symbolFor(action.sourceId))
    .filter((symbol): symbol is string => symbol !== null);
}

function rejectedRows(
  run: EngineRun,
  strategies: readonly StudioStrategy[],
  homeReason: string | undefined,
): StudioView["rejected"] {
  const rows: StudioView["rejected"] = run.decision.excludedInstruments.map((row) => ({
    id: row.id,
    label: row.id.includes("heloc")
      ? "Home equity line"
      : row.id.includes("home")
        ? "Property equity"
        : row.id,
    reason: row.reason,
  }));
  if (!rows.some((row) => row.label === "Property equity")) {
    rows.push({
      id: "jordan-home",
      label: "Property equity",
      reason: homeReason ?? "Property equity is not spendable cash.",
    });
  }
  for (const strategy of strategies) {
    if (strategy.funded) continue;
    rows.push({
      id: strategy.id,
      label: strategy.title,
      reason: "Does not fund the goal. It is not shown as a complete plan.",
    });
  }
  return rows;
}

function borrowingNote(collateral: CollateralQuote): string {
  return `The securities line is priced at 9.5% simple interest for the six-month comparison. Available credit is ${wholeUsd(collateral.limitCents)}. Borrowing room is the lower of that limit and half the pledged stocks, rounded down to the cent. At today's marks that room is ${wholeUsd(collateral.capacityBeforeCents)}. After a 25% drop in the pledged stocks it is ${wholeUsd(collateral.capacityAfterCents)}. Crypto is not collateral. A draw on this screen is proposed, not funded.`;
}

function concentrationNote(book: { hhi: number | null } | null): string {
  if (!book || book.hhi === null) {
    return "Concentration was not computed for this book.";
  }
  return `The investable book's concentration index is ${book.hhi.toFixed(3)} on a scale from 0 to 1. One would mean a single holding. Property equity is left out of that book.`;
}

function portfolioBook(policies: readonly AssetPolicy[]): { hhi: number | null } | null {
  try {
    return buildPortfolioBreakdown({
      asOfDate: jordanPersona.asOfDate,
      accounts: jordanPersona.accounts,
      holdings: jordanPersona.holdings,
      policies,
      allowSales: jordanPersona.policy.allowSales,
      propertyCount: jordanPersona.properties.length,
    });
  } catch {
    return null;
  }
}

function lotRows(run: EngineRun): StudioLotRow[] {
  const summary = summarizeFundingPlanSales(run.snapshot, run.decision.plan);
  const sold = new Map((summary?.lots ?? []).map((lot) => [lot.lotId, lot]));
  const rows: StudioLotRow[] = [];
  for (const holding of jordanPersona.holdings) {
    for (const lot of holding.lots) {
      const sale = sold.get(lot.id);
      rows.push({
        lotId: lot.id,
        symbol: holding.symbol,
        positionCents: holding.estimatedMarketValueCents,
        basisCents: lot.remainingCostBasisCents,
        soldCents: sale?.grossProceedsCents ?? null,
        taxCents: sale?.estimatedTaxCents ?? null,
        gainCents: sale?.realizedGainCents ?? null,
        longTerm: sale?.longTerm ?? null,
      });
    }
  }
  return rows;
}

interface CollateralQuote {
  securitiesBeforeCents: number;
  securitiesAfterCents: number;
  capacityBeforeCents: number;
  capacityAfterCents: number;
  limitCents: number;
}

function collateralQuote(): CollateralQuote {
  const line = jordanPersona.accounts.find((account) => account.id === "jordan-sbloc");
  const brokerage = jordanPersona.accounts.find((account) => account.id === "jordan-brokerage");
  const eligible = brokerage?.marketValueCents ?? 0;
  const empty: CollateralQuote = {
    securitiesBeforeCents: eligible,
    securitiesAfterCents: applyRatioFloor(eligible, 0.75),
    capacityBeforeCents: 0,
    capacityAfterCents: 0,
    limitCents: line?.availableCreditCents ?? 0,
  };
  if (!line || line.apr === undefined) return empty;
  const collateral = [
    {
      accountId: brokerage?.id ?? "jordan-brokerage",
      marketValueCents: eligible,
      ineligible: false,
    },
  ];
  const before = quoteExistingDraw(
    line,
    cents(0),
    annualRate(line.apr),
    180,
    0 as UnitRatio,
    collateral,
  );
  const after = quoteExistingDraw(
    line,
    cents(0),
    annualRate(line.apr),
    180,
    0.25 as UnitRatio,
    collateral,
  );
  return {
    securitiesBeforeCents: eligible,
    securitiesAfterCents: applyRatioFloor(eligible, 0.75),
    capacityBeforeCents: before.stressedCapacityCents ?? 0,
    capacityAfterCents: after.stressedCapacityCents ?? 0,
    limitCents: line.availableCreditCents ?? 0,
  };
}

/**
 * Sale marks `enumerateFundingSources` prices for each account.
 *
 * A shock uses the same `stressMarketDrop: 0.25` input as the optimizer, with no
 * lock, so protecting a symbol does not wipe the balance chip. Amounts are integer
 * cents. An account with no sellable lot is absent, and the caller keeps its seed balance.
 *
 * @param shock - True when the studio applied the 25% drop.
 * @returns Account id to the engine's mark, in cents.
 * Side effects: none.
 */
function marksByAccount(shock: boolean): ReadonlyMap<string, number> {
  const listed = enumerateFundingSources(jordanInput([], shock));
  const lotAccount = new Map<string, string>();
  for (const holding of jordanPersona.holdings) {
    for (const lot of holding.lots) lotAccount.set(lot.id, holding.accountId);
  }
  const totals = new Map<string, number>();
  for (const source of listed.sources) {
    if (source.kind !== "sell_security" && source.kind !== "sell_crypto") continue;
    const accountId = lotAccount.get(source.id);
    if (!accountId) continue;
    totals.set(accountId, (totals.get(accountId) ?? 0) + source.availableCents);
  }
  return totals;
}

function snapshotRows(
  equityCents: number | null,
  shock: boolean,
  capacityBeforeCents: number,
  borrowingRoomCents: number,
): StudioView["snapshot"] {
  const calmMarks = marksByAccount(false);
  const marks = shock ? marksByAccount(true) : null;
  const rows: StudioView["snapshot"] = [];
  for (const account of jordanPersona.accounts) {
    if (account.kind === "checking" && account.balanceCents !== undefined) {
      rows.push({
        id: account.id,
        label: "Checking",
        amountCents: account.balanceCents,
        note: "Reserve stays put",
      });
    } else if (account.kind === "savings" && account.balanceCents !== undefined) {
      rows.push({
        id: account.id,
        label: "Savings",
        amountCents: account.balanceCents,
        note: "Reserve stays put",
      });
    } else if (account.kind === "brokerage" && account.marketValueCents !== undefined) {
      const marked = marks?.get(account.id);
      const calm = calmMarks.get(account.id) ?? account.marketValueCents;
      rows.push({
        id: account.id,
        label: "Stocks",
        amountCents: marked ?? account.marketValueCents,
        note: marked === undefined ? "two purchases" : `was ${wholeUsd(calm)}`,
      });
    } else if (account.kind === "crypto" && account.marketValueCents !== undefined) {
      const marked = marks?.get(account.id);
      const calm = calmMarks.get(account.id) ?? account.marketValueCents;
      rows.push({
        id: account.id,
        label: "Crypto",
        amountCents: marked ?? account.marketValueCents,
        note: marked === undefined ? "sample prices" : `was ${wholeUsd(calm)}`,
      });
    } else if (account.kind === "line_of_credit" && account.availableCreditCents !== undefined) {
      const drawn = account.outstandingBalanceCents;
      const drawnNote = drawn === undefined ? "Available" : `${wholeUsd(drawn)} drawn today`;
      rows.push({
        id: account.id,
        label: "Securities line",
        amountCents: shock ? borrowingRoomCents : account.availableCreditCents,
        note: shock ? `was ${wholeUsd(capacityBeforeCents)}, ${drawnNote}` : drawnNote,
      });
    }
  }
  rows.push({
    id: "property-equity",
    label: "Home equity",
    amountCents: equityCents,
    note: "not used",
  });
  return rows;
}

function policyFor(symbol: string): AssetPolicy | null {
  const holding = jordanPersona.holdings.find((row) => row.symbol.toUpperCase() === symbol);
  if (!holding) return null;
  if (
    holding.assetKind !== "stock" &&
    holding.assetKind !== "etf" &&
    holding.assetKind !== "bond" &&
    holding.assetKind !== "crypto"
  ) {
    return null;
  }
  const parsed = assetPolicySchema.safeParse({
    id: `capital-studio-protect-${symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    sessionId: "capital-studio",
    scope: "all_accounts",
    instrumentKey: canonicalInstrumentKey(holding.assetKind, holding.symbol),
    instrumentKind: holding.assetKind,
    rule: "never_sell",
    collateralDisposition: "exclude",
    enabled: true,
    createdBy: "user",
    confirmedAt: CREATED_AT,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    version: 1,
  });
  return parsed.success ? parsed.data : null;
}

function purchaseGoal(): number {
  const purchase = jordanPersona.obligations.find((obligation) => obligation.type === "purchase");
  return purchase?.amountCents ?? 0;
}

function purchaseDue(): string {
  const purchase = jordanPersona.obligations.find((obligation) => obligation.type === "purchase");
  return purchase?.dueDate ?? jordanPersona.asOfDate;
}

function signature(plan: FundingPlan): string {
  return plan.actions
    .map((action) => `${action.kind}:${action.sourceId}:${action.amountCents}`)
    .join("|");
}

function specIdOf(planId: string): string {
  const body = planId.startsWith("jordan-") ? planId.slice("jordan-".length) : planId;
  for (const specId of SPEC_IDS) {
    if (body === specId || body.startsWith(`${specId}-`)) return specId;
  }
  return body;
}

function sumKind(plan: FundingPlan, kind: FundingAction["kind"]): number {
  return plan.actions
    .filter((action) => action.kind === kind)
    .reduce((sum, action) => sum + action.amountCents, 0);
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/**
 * @param iso - `YYYY-MM-DD` scenario date.
 * @returns A US long date that does not apply a local timezone.
 * Side effects: none.
 */
function formatScenarioDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return iso;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}
