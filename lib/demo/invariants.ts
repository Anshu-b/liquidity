/**
 * @module
 * Checks that the seeds and the oracles describe the same plan arithmetic.
 *
 * This is not the funding engine. It only re-adds the figures the plan states
 * in prose, using integer cents, and compares them to both JSON files.
 */
import { addCents, cents, subtractCents } from "@/lib/contracts";
import type { FinancialAccount, Obligation } from "@/lib/contracts";
import type { PersonaSeed } from "@/lib/demo/schema";
import type { AlexOracle, JordanOracle } from "@/lib/demo/oracles";

function account(seed: PersonaSeed, id: string): FinancialAccount {
  const found = seed.accounts.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Missing account ${id} on ${seed.id}.`);
  }
  return found;
}

function obligation(seed: PersonaSeed, id: string): Obligation {
  const found = seed.obligations.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Missing obligation ${id} on ${seed.id}.`);
  }
  return found;
}

function assertEqual(actual: number, expected: number, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected} cents, found ${actual}.`);
  }
}

/**
 * Recomputes the Alex identities from the seed and compares them to the oracle.
 *
 * @param seed - Parsed `data/demo/alex.json`.
 * @param oracle - Parsed `data/demo/alex.expected.json`.
 * @throws When a balance, date, or funding identity disagrees with the plan.
 * Side effects: none.
 */
export function assertAlexOracle(seed: PersonaSeed, oracle: AlexOracle): void {
  if (seed.id !== "alex" || seed.asOfDate !== oracle.asOfDate) {
    throw new Error("Alex seed and oracle are not the same scenario.");
  }
  const checking = account(seed, "alex-checking");
  const savings = account(seed, "alex-savings");
  const card = account(seed, "alex-card");
  const brokerage = account(seed, "alex-brokerage");
  const rent = obligation(seed, "alex-rent");
  const utilities = obligation(seed, "alex-utilities");
  const statement = obligation(seed, "alex-card-statement");
  const october = seed.inflows.find((inflow) => inflow.id === "alex-payroll-oct");
  const november = seed.inflows.find((inflow) => inflow.id === "alex-payroll-nov");
  if (!october || !november) {
    throw new Error("Alex payroll inflows are missing.");
  }
  if (october.verified || november.verified) {
    throw new Error("Alex payroll is conditional and must stay unverified in the seed.");
  }

  const checkingBalance = checking.balanceCents ?? cents(0);
  const savingsBalance = savings.balanceCents ?? cents(0);
  assertEqual(checkingBalance, oracle.checkingBalanceCents, "checking");
  assertEqual(savingsBalance, oracle.savingsBalanceCents, "savings");
  assertEqual(seed.policy.checkingFloorCents, oracle.checkingFloorCents, "checking floor");
  assertEqual(seed.policy.savingsFloorCents, oracle.savingsFloorCents, "savings floor");
  assertEqual(savings.apy ?? Number.NaN, 0.0375, "savings APY");
  assertEqual(card.currentBalanceCents ?? cents(0), 340_000, "card current balance");
  assertEqual(card.statementBalanceCents ?? cents(0), statement.amountCents, "statement balance");
  assertEqual(card.apr ?? Number.NaN, 0.2499, "card APR");
  if (brokerage.fundingEligible || brokerage.executionEnabled) {
    throw new Error("Alex brokerage is disabled for routine funding and is not executable.");
  }
  if (seed.accounts.some((item) => item.executionEnabled)) {
    throw new Error("Alex seed must not enable live execution.");
  }

  const obligationsTotal = addCents(
    addCents(rent.amountCents, utilities.amountCents),
    statement.amountCents,
  );
  assertEqual(obligationsTotal, oracle.obligationsTotalCents, "obligations total");

  const checkingAfter = addCents(checkingBalance, october.amountCents);
  assertEqual(
    checkingAfter,
    oracle.onTimePayroll.checkingAfterInflowCents,
    "checking after paycheck",
  );
  const onTimeNeed = addCents(
    subtractCents(obligationsTotal, checkingAfter),
    seed.policy.checkingFloorCents,
  );
  assertEqual(onTimeNeed, oracle.onTimePayroll.netSavingsContributionCents, "on-time savings");
  assertEqual(onTimeNeed, 151_900, "on-time savings literal");

  const checkingAfterRent = subtractCents(checkingBalance, rent.amountCents);
  const earlyTopUp = subtractCents(seed.policy.checkingFloorCents, checkingAfterRent);
  assertEqual(earlyTopUp, oracle.onTimePayroll.earlyTopUp.amountCents, "early top-up");
  assertEqual(earlyTopUp, 62_500, "early top-up literal");
  const remainder = subtractCents(onTimeNeed, earlyTopUp);
  assertEqual(
    remainder,
    oracle.onTimePayroll.remainingContributionAfterPaycheckCents,
    "remainder after top-up",
  );

  const delayedNeed = addCents(
    subtractCents(obligationsTotal, checkingBalance),
    seed.policy.checkingFloorCents,
  );
  assertEqual(delayedNeed, oracle.delayedPayroll.netSavingsContributionCents, "delayed savings");
  assertEqual(delayedNeed, 370_900, "delayed savings literal");
  const maxDraw = subtractCents(savingsBalance, seed.policy.savingsFloorCents);
  assertEqual(maxDraw, oracle.delayedPayroll.maxSavingsDrawCents, "max savings draw");
  if (delayedNeed > maxDraw) {
    throw new Error("Delayed Alex plan should remain feasible against the savings floor.");
  }
  assertEqual(
    subtractCents(savingsBalance, delayedNeed),
    oracle.delayedPayroll.horizonSavingsCents,
    "horizon savings",
  );
  assertEqual(
    seed.policy.checkingFloorCents,
    oracle.delayedPayroll.horizonCheckingCents,
    "horizon checking",
  );
}

/**
 * Recomputes the Jordan structural identities. Does not price a strategy.
 *
 * @param seed - Parsed `data/demo/jordan.json`.
 * @param oracle - Parsed `data/demo/jordan.expected.json`.
 * @throws When a plan figure disagrees with the seed.
 * Side effects: none.
 */
export function assertJordanOracle(seed: PersonaSeed, oracle: JordanOracle): void {
  if (seed.id !== "jordan" || seed.asOfDate !== oracle.asOfDate) {
    throw new Error("Jordan seed and oracle are not the same scenario.");
  }
  const checking = account(seed, "jordan-checking");
  const savings = account(seed, "jordan-savings");
  const brokerage = account(seed, "jordan-brokerage");
  const crypto = account(seed, "jordan-crypto");
  const line = account(seed, "jordan-sbloc");
  const purchase = obligation(seed, "jordan-purchase");
  const home = seed.properties[0];
  if (!home) {
    throw new Error("Jordan property is missing.");
  }
  if (seed.accounts.some((item) => item.executionEnabled)) {
    throw new Error("Jordan seed must not enable live execution.");
  }

  const spendable = addCents(
    subtractCents(checking.balanceCents ?? cents(0), seed.policy.checkingFloorCents),
    subtractCents(savings.balanceCents ?? cents(0), seed.policy.savingsFloorCents),
  );
  assertEqual(spendable, oracle.protectedSpendableCashCents, "protected cash");
  assertEqual(
    brokerage.marketValueCents ?? cents(0),
    oracle.securitiesMarketValueCents,
    "securities",
  );
  assertEqual(crypto.marketValueCents ?? cents(0), oracle.cryptoMarketValueCents, "crypto");
  assertEqual(purchase.amountCents, oracle.needCents, "capital need");
  assertEqual(purchase.dueDate === oracle.dueDate ? 1 : 0, 1, "due date");

  const lotValues = seed.holdings
    .filter((holding) => holding.accountId === "jordan-brokerage")
    .reduce((total, holding) => total + holding.estimatedMarketValueCents, 0);
  assertEqual(lotValues, oracle.securitiesMarketValueCents, "lot market sum");
  const cryptoValues = seed.holdings
    .filter((holding) => holding.accountId === "jordan-crypto")
    .reduce((total, holding) => total + holding.estimatedMarketValueCents, 0);
  assertEqual(cryptoValues, oracle.cryptoMarketValueCents, "crypto mark sum");

  const equity = subtractCents(home.estimatedValueCents ?? cents(0), home.outstandingMortgageCents);
  assertEqual(equity, oracle.propertyEquityCents, "property equity");
  if (home.valuationMethod !== "scenario_assumption") {
    throw new Error(
      "Jordan property must stay a scenario assumption until a real index is sourced.",
    );
  }
  assertEqual(line.apr ?? Number.NaN, oracle.sbloc.apr, "SBLOC APR");
  assertEqual(
    line.availableCreditCents ?? cents(0),
    oracle.sbloc.availableCents,
    "SBLOC available",
  );
  assertEqual(line.creditLimitCents ?? cents(0), oracle.sbloc.limitCents, "SBLOC limit");
  if (line.creditFacility !== "sbloc" || line.creditTerms?.rateVariability !== "variable") {
    throw new Error("Jordan's line must be the variable securities-backed facility.");
  }
  if (line.creditTerms?.maxLtv !== oracle.sbloc.maxLtv) {
    throw new Error("SBLOC LTV covenant drifted.");
  }
  const heloc = seed.hypotheticalFacilities.find(
    (facility) => facility.id === oracle.hypotheticalHeloc.id,
  );
  if (!heloc || heloc.eligibleForDueDateFeasibility !== false) {
    throw new Error("Hypothetical HELOC must be ineligible for due-date feasibility.");
  }
  if (heloc.disclosure !== oracle.hypotheticalHeloc.requiredLabel) {
    throw new Error("Hypothetical HELOC disclosure drifted from the plan sentence.");
  }
  if (oracle.costOracle !== null) {
    throw new Error("Jordan has no published optimal-cost oracle in this scaffold.");
  }
}
