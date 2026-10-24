/**
 * @module
 * Safe-to-spend on the protected lane.
 *
 * The figure is the largest immediate checking spend that still leaves every
 * confirmed obligation payable from verified cash, without sales and without
 * estimated credit. Missing or stale checking balances return an uncertainty
 * result instead of a zero that looks like a calculation.
 */
import type { Cents } from "@/lib/contracts";
import { cents } from "@/lib/contracts";
import { buildCandidate } from "@/lib/finance/schedule";
import { checkingUncertainty, normalizeSnapshot, primaryChecking } from "@/lib/finance/snapshot";
import { simulate } from "@/lib/finance/simulate";
import type { EngineSnapshot, OptimizeInput } from "@/lib/finance/types";

/** Result of the protected-lane spend search. */
export interface SafeToSpendAssessment {
  /** `computed` has an integer cent amount. `insufficient_verified_data` does not. */
  status: "computed" | "insufficient_verified_data";
  amountCents: Cents | null;
  reasons: string[];
}

/**
 * Binary-searches an immediate checking outflow. The search uses only confirmed
 * savings above the savings floor. It does not sell securities or draw a line.
 *
 * @param input - Same snapshot `optimizeFunding` receives.
 * @returns A cent amount, or null when checking itself is not verified.
 * Side effects: none.
 */
export function assessSafeToSpend(input: OptimizeInput): SafeToSpendAssessment {
  const snapshot = verifiedCashSnapshot(normalizeSnapshot(input));
  const uncertainty = checkingUncertainty(snapshot);
  if (uncertainty.length > 0) {
    return {
      status: "insufficient_verified_data",
      amountCents: null,
      reasons: uncertainty,
    };
  }
  const checking = primaryChecking(snapshot.accounts);
  const balance = checking?.balanceCents ?? 0;
  let low = 0;
  let high = balance;
  let best = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (protectedSpendWorks(snapshot, mid)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const reasons =
    best === 0
      ? ["No additional verified checking spend keeps the protected lane inside both floors."]
      : [
          "Safe to spend uses confirmed cash only. Unverified inflows, sales, and estimated credit are excluded.",
        ];
  return { status: "computed", amountCents: cents(best), reasons };
}

/**
 * Drops savings and lines that are not confirmed. Sales stay off because the spec below does not sell.
 *
 * @param snapshot - Normalized snapshot.
 * @returns A copy whose unconfirmed savings accounts cannot be drawn.
 * Side effects: none.
 */
function verifiedCashSnapshot(snapshot: EngineSnapshot): EngineSnapshot {
  return {
    ...snapshot,
    accounts: snapshot.accounts.map((account) => {
      if (account.kind !== "savings") {
        return account;
      }
      if (account.observation.verification === "confirmed" && account.balanceCents !== undefined) {
        return account;
      }
      return { ...account, fundingEligible: false };
    }),
    stressMarketDrop: 0,
  };
}

/**
 * @param snapshot - Cash-only snapshot.
 * @param spendCents - Immediate checking outflow being tested.
 * @returns True when a protected savings plan still clears both floors.
 * Side effects: none.
 */
function protectedSpendWorks(snapshot: EngineSnapshot, spendCents: number): boolean {
  const built = buildCandidate(
    snapshot,
    {
      id: "safe-spend",
      family: "checking_then_savings",
      paymentTiming: "buffer",
      preserveCheckingSurplus: false,
      relyOnUnverifiedInflows: false,
      useSavings: true,
      saleMode: "none",
      saleFraction: 1,
      useLine: false,
      accelerateRevolving: false,
    },
    spendCents,
  );
  if (built.unfilledCents > 0) {
    return false;
  }
  const days = simulate(snapshot, {
    includeUnverifiedInflows: false,
    paymentTiming: "buffer",
    actions: built.actions,
    immediateSpendCents: spendCents,
  });
  return days.every((day) => day.policyBreaches.length === 0);
}
