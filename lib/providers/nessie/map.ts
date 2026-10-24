/**
 * @module
 * Maps Nessie rows into contract accounts, snapshots, and ledger transactions.
 * Live rows use `origin: "nessie_sandbox"`. Fixture rows use `origin: "scenario"`.
 * `executionEnabled` stays false. A read is not a provider acknowledgement.
 */
import type { FinancialAccount, NessieAccountSnapshot, Transaction } from "@/lib/contracts";
import {
  financialAccountSchema,
  nessieAccountSnapshotSchema,
  transactionSchema,
} from "@/lib/contracts";
import type { ResponseProvenance } from "@/lib/contracts";
import type { NessieAccount, NessieDeposit, NessiePurchase } from "@/lib/providers/nessie/inbound";
import { dollarsToCents } from "@/lib/providers/nessie/money";

/** Which contract account a provider account should post onto. */
export interface NessieAccountBinding {
  /** Contract persona id, such as `alex`. */
  personaId: string;
  /** Contract account id written on the ledger leg. */
  accountId: string;
  /** Nessie `_id`, or a fixture id when `provenance` is fixture. */
  providerAccountId: string;
  accountKind: "checking" | "savings" | "credit_card";
}

/**
 * @param account - Parsed Nessie account.
 * @param observedAt - ISO timestamp for this read.
 * @param provenance - `live` for a sponsor body, `fixture` for the offline catalog.
 * @param fallbackReason - Set on fixture snapshots.
 * @returns A contract snapshot. Balance is the absolute cent conversion of `account.balance`.
 * @throws If the snapshot fails the contract schema.
 * Side effects: none.
 */
export function toAccountSnapshot(
  account: NessieAccount,
  observedAt: string,
  provenance: ResponseProvenance,
  fallbackReason?: string,
): NessieAccountSnapshot {
  return nessieAccountSnapshotSchema.parse({
    providerAccountId: account._id,
    balanceCents: dollarsToCents(account.balance),
    observedAt,
    provenance,
    ...(fallbackReason ? { fallbackReason } : {}),
  });
}

/**
 * @param account - Parsed Nessie account.
 * @param personaId - Contract persona id.
 * @param accountId - Contract account id. For a live row this is derived from `_id`.
 * @param observedAt - ISO timestamp.
 * @param provenance - Selects the observation origin.
 * @returns A contract account. Credit-card balances land on `currentBalanceCents`.
 * @throws If the account fails `financialAccountSchema`.
 * Side effects: none.
 */
export function toFinancialAccount(
  account: NessieAccount,
  personaId: string,
  accountId: string,
  observedAt: string,
  provenance: ResponseProvenance,
): FinancialAccount {
  const kind =
    account.type === "Checking"
      ? "checking"
      : account.type === "Savings"
        ? "savings"
        : "credit_card";
  const balance = dollarsToCents(account.balance);
  const live = provenance === "live";
  return financialAccountSchema.parse({
    id: accountId,
    personaId,
    kind,
    name: account.nickname,
    ...(kind === "credit_card" ? { currentBalanceCents: balance } : { balanceCents: balance }),
    institution: live ? "Capital One Nessie sandbox" : "Fixture",
    ...(live ? { providerAccountId: account._id } : {}),
    observation: {
      origin: live ? "nessie_sandbox" : "scenario",
      observedAt,
      verification: live ? "confirmed" : "estimated",
      ...(live ? { providerReference: account._id } : {}),
    },
    includedInForecast: true,
    fundingEligible: kind !== "credit_card",
    executionEnabled: false,
  });
}

/**
 * Maps a purchase into one expense leg.
 * A checking or savings purchase decreases the asset. A credit-card purchase
 * increases the amount owed. Cancelled rows return null.
 *
 * @param purchase - Parsed purchase.
 * @param binding - Account the purchase posts to.
 * @param observedAt - ISO timestamp.
 * @param provenance - Observation origin selector.
 * @returns A contract transaction, or null when the status is cancelled.
 * @throws If the transaction fails `transactionSchema` or the amount is not finite.
 * Side effects: none.
 */
export function toPurchaseTransaction(
  purchase: NessiePurchase,
  binding: NessieAccountBinding,
  observedAt: string,
  provenance: ResponseProvenance,
): Transaction | null {
  if (isCancelled(purchase.status)) return null;
  const amount = dollarsToCents(purchase.amount);
  const signed = binding.accountKind === "credit_card" ? amount : -amount;
  return toMovement({
    providerId: purchase._id,
    prefix: "purchase",
    bookedOn: purchase.purchase_date,
    description: purchase.description?.trim() || "Nessie purchase",
    kind: "expense",
    signed,
    binding,
    observedAt,
    provenance,
  });
}

/**
 * Maps a deposit into one income leg.
 * A checking or savings deposit increases the asset. A credit-card deposit
 * decreases the amount owed. Cancelled rows return null.
 *
 * @param deposit - Parsed deposit.
 * @param binding - Account the deposit posts to.
 * @param observedAt - ISO timestamp.
 * @param provenance - Observation origin selector.
 * @returns A contract transaction, or null when the status is cancelled.
 * @throws If the transaction fails `transactionSchema`.
 * Side effects: none.
 */
export function toDepositTransaction(
  deposit: NessieDeposit,
  binding: NessieAccountBinding,
  observedAt: string,
  provenance: ResponseProvenance,
): Transaction | null {
  if (isCancelled(deposit.status)) return null;
  const amount = dollarsToCents(deposit.amount);
  const signed = binding.accountKind === "credit_card" ? -amount : amount;
  return toMovement({
    providerId: deposit._id,
    prefix: "deposit",
    bookedOn: deposit.transaction_date,
    description: deposit.description?.trim() || "Nessie deposit",
    kind: "income",
    signed,
    binding,
    observedAt,
    provenance,
  });
}

/**
 * Builds a contract id from a provider id.
 *
 * @param prefix - Short prefix such as `purchase` or `nessie`.
 * @param providerId - Provider identifier.
 * @returns An id that matches `idSchema`, at most 81 characters.
 * @throws If the cleaned id would be empty.
 * Side effects: none.
 */
export function contractIdFromProvider(prefix: string, providerId: string): string {
  const cleaned = providerId.replace(/[^A-Za-z0-9_-]/g, "");
  const combined = `${prefix}-${cleaned}`.slice(0, 81);
  if (!/^[A-Za-z0-9]/.test(combined)) {
    throw new Error("Provider id cannot be mapped onto a contract id.");
  }
  return combined;
}

/**
 * @param status - Nessie status string. Cancelled rows are not booked.
 * @returns True for `cancelled` in any letter case.
 * Side effects: none.
 */
function isCancelled(status: string): boolean {
  return status.toLowerCase() === "cancelled";
}

/**
 * @param input - Leg amount and description.
 * @returns A validated one-leg transaction.
 * @throws If the schema rejects the row.
 * Side effects: none.
 */
function toMovement(input: {
  providerId: string;
  prefix: string;
  bookedOn: string;
  description: string;
  kind: "expense" | "income";
  signed: number;
  binding: NessieAccountBinding;
  observedAt: string;
  provenance: ResponseProvenance;
}): Transaction {
  const id = contractIdFromProvider(input.prefix, input.providerId);
  const live = input.provenance === "live";
  return transactionSchema.parse({
    id,
    personaId: input.binding.personaId,
    bookedOn: input.bookedOn,
    eventPriority: 0,
    description: input.description,
    kind: input.kind,
    legs: [
      {
        id: contractIdFromProvider("leg", id),
        accountId: input.binding.accountId,
        amountCents: input.signed,
        memo: input.description,
      },
    ],
    observation: {
      origin: live ? "nessie_sandbox" : "scenario",
      observedAt: input.observedAt,
      verification: live ? "confirmed" : "estimated",
      ...(live ? { providerReference: input.providerId } : {}),
    },
  });
}
