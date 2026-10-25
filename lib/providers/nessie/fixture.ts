/**
 * @module
 * Offline Nessie rows for Alex and Jordan.
 * Balances are the plan's published scenario dollars. Ids are fixture ids.
 * Nothing here is a sandbox account id, and the observation origin is `scenario`.
 */
import type { NessieAccountSnapshot, ResponseProvenance } from "@/lib/contracts";
import { nessieAccountSnapshotSchema } from "@/lib/contracts";
import type { NessieAccount, NessieDeposit, NessiePurchase } from "@/lib/providers/nessie/inbound";
import { dollarsToCents } from "@/lib/providers/nessie/money";

/** One offline account the fixture client can return. */
export interface FixtureNessieAccount {
  personaId: "alex" | "jordan";
  providerAccountId: string;
  account: NessieAccount;
}

const ACCOUNTS: readonly FixtureNessieAccount[] = [
  account("alex", "fixture-alex-checking", "Checking", "Alex checking", 1_800),
  account("alex", "fixture-alex-savings", "Savings", "Alex savings", 6_000),
  account("jordan", "fixture-jordan-checking", "Checking", "Ishayu checking", 4_000),
  account("jordan", "fixture-jordan-savings", "Savings", "Ishayu savings", 8_000),
];

/**
 * Recorded purchase shape: dollars, `purchase_date`, and a status string.
 * Twelve dollars is a fixture amount, not an obligation from the seed.
 */
export const FIXTURE_PURCHASE: NessiePurchase = {
  _id: "fixture-purchase-1",
  merchant_id: "fixture-merchant",
  medium: "balance",
  purchase_date: "2026-10-01",
  amount: 12,
  status: "completed",
  description: "Fixture purchase",
};

/** Recorded deposit shape. Twenty dollars is a fixture amount, not payroll. */
export const FIXTURE_DEPOSIT: NessieDeposit = {
  _id: "fixture-deposit-1",
  type: "deposit",
  transaction_date: "2026-10-01",
  status: "completed",
  medium: "balance",
  amount: 20,
  description: "Fixture deposit",
};

/**
 * @param personaId - When set, only that persona's accounts are returned.
 * @returns The fixture account catalog.
 * Side effects: none.
 */
export function fixtureAccountCatalog(
  personaId?: "alex" | "jordan",
): readonly FixtureNessieAccount[] {
  if (!personaId) return ACCOUNTS;
  return ACCOUNTS.filter((row) => row.personaId === personaId);
}

/**
 * @param providerAccountId - Fixture id or a live id.
 * @returns The catalog row, or null when the id is not a fixture account.
 * Side effects: none.
 */
export function findFixtureAccount(providerAccountId: string): FixtureNessieAccount | null {
  return ACCOUNTS.find((row) => row.providerAccountId === providerAccountId) ?? null;
}

/**
 * @param observedAt - ISO timestamp stamped on every snapshot.
 * @param reason - Why this fixture is being served.
 * @param personaId - Optional filter.
 * @returns Contract snapshots with `provenance: "fixture"`.
 * @throws If a snapshot fails the contract schema.
 * Side effects: none.
 */
export function fixtureSnapshots(
  observedAt: string,
  reason: string,
  personaId?: "alex" | "jordan",
): NessieAccountSnapshot[] {
  return fixtureAccountCatalog(personaId).map((row) =>
    nessieAccountSnapshotSchema.parse({
      providerAccountId: row.providerAccountId,
      balanceCents: dollarsToCents(row.account.balance),
      observedAt,
      provenance: "fixture" satisfies ResponseProvenance,
      fallbackReason: reason,
    }),
  );
}

/**
 * @param personaId - Demo persona.
 * @param providerAccountId - Stable fixture id.
 * @param type - Nessie account type.
 * @param nickname - Display name.
 * @param balanceDollars - Scenario balance in dollars.
 * @returns A catalog row.
 * Side effects: none.
 */
function account(
  personaId: "alex" | "jordan",
  providerAccountId: string,
  type: "Checking" | "Savings",
  nickname: string,
  balanceDollars: number,
): FixtureNessieAccount {
  return {
    personaId,
    providerAccountId,
    account: {
      _id: providerAccountId,
      type,
      nickname,
      rewards: 0,
      balance: balanceDollars,
      account_number: "0000000000000000",
      customer_id: `fixture-customer-${personaId}`,
    },
  };
}
