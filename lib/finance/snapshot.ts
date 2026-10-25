/**
 * @module
 * Normalizes a planning input and rejects a ledger that cannot be projected.
 *
 * Overrides apply to this calculation only. They do not rewrite a stored policy.
 * Invalid transfers throw before any daily row is produced.
 */
import type { FinancialAccount, Obligation } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { DEFAULT_COST_ASSUMPTIONS } from "@/lib/finance/assumptions";
import { FinanceError } from "@/lib/finance/errors";
import type { EngineSnapshot, OptimizeInput, ProjectionInput } from "@/lib/finance/types";

/**
 * Rejects a snapshot that would project a lie: duplicate transaction ids,
 * fractional cents, or transfer legs that do not sum to zero.
 *
 * @param input - Projector input, already expected to be contract-shaped.
 * @throws FinanceError `duplicate_transaction`, `fractional_cents`, or `unbalanced_transfer`.
 * Side effects: none. Returns nothing when the snapshot can be projected.
 */
export function assertProjectable(input: ProjectionInput): void {
  const seen = new Set<string>();
  for (const transaction of input.transactions) {
    if (seen.has(transaction.id)) {
      throw new FinanceError(
        "duplicate_transaction",
        `Transaction ${transaction.id} is duplicated. Projection stopped before any balance was produced.`,
      );
    }
    seen.add(transaction.id);
    let legSum = 0;
    for (const leg of transaction.legs) {
      if (!Number.isSafeInteger(leg.amountCents)) {
        throw new FinanceError(
          "fractional_cents",
          `Leg ${leg.id} is not an integer number of cents.`,
        );
      }
      legSum += leg.amountCents;
    }
    if (transaction.kind === "transfer" && legSum !== 0) {
      throw new FinanceError(
        "unbalanced_transfer",
        `Transfer ${transaction.id} legs sum to ${legSum} cents, not zero.`,
      );
    }
    if (transaction.kind === "transfer" && transaction.legs.length < 2) {
      throw new FinanceError(
        "unbalanced_transfer",
        `Transfer ${transaction.id} needs two matched legs.`,
      );
    }
  }
}

/**
 * @param input - Raw optimize or project input.
 * @param obligationIds - Obligations this run must cover. Defaults to every unpaid obligation.
 * @returns A snapshot with empties filled, purchase overrides applied, and floors replaced when requested.
 * Side effects: none. Does not mutate `input`.
 */
export function normalizeSnapshot(
  input: ProjectionInput | OptimizeInput,
  obligationIds?: readonly string[],
): EngineSnapshot {
  const optimize = input as OptimizeInput;
  const override = optimize.override;
  const policy = {
    ...input.policy,
    checkingFloorCents:
      override?.checkingFloorCents !== undefined
        ? cents(override.checkingFloorCents)
        : input.policy.checkingFloorCents,
    savingsFloorCents:
      override?.savingsFloorCents !== undefined
        ? cents(override.savingsFloorCents)
        : input.policy.savingsFloorCents,
  };

  const selected =
    obligationIds ??
    optimize.obligationIds ??
    input.obligations
      .filter((obligation) => obligation.status !== "paid")
      .map((obligation) => obligation.id);

  const obligations = input.obligations.map((obligation) =>
    applyPurchaseOverride(obligation, selected, override),
  );

  const personaId = input.accounts[0]?.personaId ?? "persona";
  const repaymentMonths =
    override?.repaymentMonths ?? DEFAULT_COST_ASSUMPTIONS.defaultRepaymentMonths;

  return {
    asOfDate: input.asOfDate,
    horizonDays: input.horizonDays,
    accounts: input.accounts,
    obligations,
    inflows: input.inflows,
    policy,
    transactions: input.transactions,
    holdings: input.holdings ?? [],
    assetPolicies: input.assetPolicies ?? [],
    properties: input.properties ?? [],
    hypotheticalFacilities: input.hypotheticalFacilities ?? [],
    obligationIds: [...selected],
    personaId,
    createdAt: optimize.createdAt ?? `${input.asOfDate}T00:00:00.000Z`,
    repaymentMonths,
    stressMarketDrop: optimize.stressMarketDrop ?? 0,
    plannedActions: input.plannedActions ?? [],
    explainedLane: input.explainedLane ?? "conditional",
    paymentDateOverrides: input.paymentDateOverrides ?? {},
  };
}

/**
 * @param obligation - Original obligation.
 * @param selected - Ids this run is funding.
 * @param override - Optional purchase amount and due date.
 * @returns The obligation, with a purchase override applied only to selected purchase rows.
 * Side effects: none.
 */
function applyPurchaseOverride(
  obligation: Obligation,
  selected: readonly string[],
  override: OptimizeInput["override"],
): Obligation {
  if (!override || obligation.type !== "purchase" || !selected.includes(obligation.id)) {
    return obligation;
  }
  return {
    ...obligation,
    amountCents:
      override.purchaseAmountCents !== undefined
        ? cents(override.purchaseAmountCents)
        : obligation.amountCents,
    dueDate: override.purchaseDueOn ?? obligation.dueDate,
  };
}

/**
 * @param accounts - Persona accounts.
 * @returns The checking account the projector pays from, lowest id first.
 * Side effects: none.
 */
export function primaryChecking(
  accounts: readonly FinancialAccount[],
): FinancialAccount | undefined {
  return accounts
    .filter((account) => account.kind === "checking" && account.includedInForecast)
    .sort((left, right) => left.id.localeCompare(right.id))[0];
}

/**
 * @param accounts - Persona accounts.
 * @returns Savings accounts included in the forecast, lowest APY first. A missing APY sorts last.
 * Side effects: none.
 */
export function savingsAccounts(accounts: readonly FinancialAccount[]): FinancialAccount[] {
  return accounts
    .filter((account) => account.kind === "savings" && account.includedInForecast)
    .sort((left, right) => {
      const apyOrder = (left.apy ?? 2) - (right.apy ?? 2);
      if (apyOrder !== 0) {
        return apyOrder;
      }
      return left.id.localeCompare(right.id);
    });
}

/**
 * True when a name looks like a retirement account. The contract has no retirement kind.
 *
 * @param account - Account being considered as a funding source.
 * @returns True for IRA, 401(k), 403(b), pension, or a name that says retirement.
 * Side effects: none.
 */
export function isRetirementAccount(account: FinancialAccount): boolean {
  const label = `${account.id} ${account.name}`.toLowerCase();
  return /retirement|401|403|ira|pension/.test(label);
}

/**
 * Reasons a checking balance cannot support a definitive safe-to-spend figure.
 *
 * @param snapshot - Normalized snapshot.
 * @returns Stable reason codes. Empty when checking was confirmed.
 * Side effects: none.
 */
export function checkingUncertainty(snapshot: EngineSnapshot): string[] {
  const checking = primaryChecking(snapshot.accounts);
  if (!checking) {
    return ["checking_account_missing"];
  }
  if (checking.balanceCents === undefined) {
    return ["checking_balance_missing"];
  }
  if (
    checking.observation.verification === "unavailable" ||
    checking.observation.verification === "stale"
  ) {
    return [`checking_verification_${checking.observation.verification}`];
  }
  return [];
}
