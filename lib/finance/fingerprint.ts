/**
 * @module
 * Canonical fingerprint of the inputs that change a forecast.
 *
 * `createdAt` is not included. Two calls that differ only by the timestamp
 * still share a forecast hash, which is what makes a repeated submission
 * recognizable.
 */
import { stableHash } from "@/lib/finance/hash";
import type { EngineSnapshot } from "@/lib/finance/types";

/**
 * @param snapshot - Normalized snapshot.
 * @returns 16 hex characters. The same inputs always return the same string.
 * Side effects: none.
 */
export function snapshotFingerprint(snapshot: EngineSnapshot): string {
  const byId = <T extends { id: string }>(rows: readonly T[]) =>
    [...rows].sort((left, right) => left.id.localeCompare(right.id));
  const body: Record<string, unknown> = {
    asOfDate: snapshot.asOfDate,
    horizonDays: snapshot.horizonDays,
    accounts: byId(snapshot.accounts),
    obligations: byId(snapshot.obligations),
    inflows: byId(snapshot.inflows),
    policy: snapshot.policy,
    transactions: byId(snapshot.transactions),
    holdings: byId(snapshot.holdings),
    properties: byId(snapshot.properties),
    hypotheticalFacilities: byId(snapshot.hypotheticalFacilities),
    obligationIds: [...snapshot.obligationIds].sort(),
    repaymentMonths: snapshot.repaymentMonths,
    stressMarketDrop: snapshot.stressMarketDrop,
  };
  if (snapshot.assetPolicies.length > 0) {
    body.assetPolicies = [...snapshot.assetPolicies]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((policy) => ({
        id: policy.id,
        instrumentKey: policy.instrumentKey,
        instrumentKind: policy.instrumentKind,
        scope: policy.scope,
        accountId: policy.accountId ?? null,
        holdingId: policy.holdingId ?? null,
        rule: policy.rule,
        minUnitsHeld: policy.minUnitsHeld ?? null,
        collateralDisposition: policy.collateralDisposition,
        enabled: policy.enabled,
        version: policy.version,
      }));
  }
  return stableHash(body);
}
