/**
 * @module
 * Nessie reads and the rule for when a transfer counts as posted.
 *
 * Fixture activity is not a ledger. `unknown` is not retried from this module.
 * Raw bodies and keys are not stored.
 */
import { cents, type NessieTransferResult, type Transaction } from "@/lib/contracts";
import type { LiquidityNessieAdapter, NessieAccountBinding, NessieActivity } from "@/lib/providers";
import { getAdapters } from "@/app/api/_lib/adapters";

const unknownKeys = new Set<string>();

/**
 * True only when a sponsor acknowledged a posted transfer.
 *
 * @param result - Transfer result. Cents are not consulted.
 * @returns False for fixture, `unknown`, `pending`, `failed`, and a post with no reference.
 * Side effects: none.
 */
export function transferEnablesExecution(result: NessieTransferResult): boolean {
  return (
    result.provenance === "live" &&
    result.status === "posted" &&
    typeof result.providerReference === "string" &&
    result.providerReference.length > 0
  );
}

/**
 * Maps activity into ledger rows only when the read is live.
 *
 * @param binding - Contract account plus the provider account id.
 * @returns Live transactions, or an empty list when provenance is `fixture`.
 * Side effects: one `readActivity` call. Does not write Convex.
 */
export async function ledgerFromActivity(binding: NessieAccountBinding): Promise<{
  applied: boolean;
  provenance: NessieActivity["provenance"];
  transactions: Transaction[];
  fallbackReason?: string;
}> {
  const activity = await getAdapters().nessie.readActivity(binding);
  if (activity.provenance !== "live") {
    return {
      applied: false,
      provenance: activity.provenance,
      transactions: [],
      ...(activity.fallbackReason ? { fallbackReason: activity.fallbackReason } : {}),
    };
  }
  return { applied: true, provenance: "live", transactions: activity.transactions };
}

/**
 * Sends one transfer. A previous `unknown` for the same key is returned again
 * without a second POST.
 *
 * @param request - Accounts, cents, and a fresh idempotency key.
 * @param nessie - Adapter. Defaults to the process instance.
 * @returns The adapter result. `executionEnabled` is not a field of this result.
 * Side effects: at most one `transfer` call for a key that previously returned `unknown`.
 */
export async function transferOnce(
  request: {
    fromProviderAccountId: string;
    toProviderAccountId: string;
    amountCents: number;
    idempotencyKey: string;
    description: string;
  },
  nessie: Pick<LiquidityNessieAdapter, "transfer"> = getAdapters().nessie,
): Promise<NessieTransferResult> {
  if (unknownKeys.has(request.idempotencyKey)) {
    return {
      status: "unknown",
      provenance: "live",
      fallbackReason: "A lost transfer was not sent again.",
    };
  }
  const result = await nessie.transfer({
    ...request,
    amountCents: cents(request.amountCents),
  });
  if (result.status === "unknown") unknownKeys.add(request.idempotencyKey);
  return result;
}
