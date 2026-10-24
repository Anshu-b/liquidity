/**
 * @module
 * Deterministic recovery note used when CREAO is not called or the call fails
 * before a run id exists. The note quotes the incident packet. It is not a
 * completed sponsor run, so `providerStatus` is `failed`.
 */
import type { CreaoIncidentPacket, CreaoRunHandle } from "@/lib/contracts";
import { creaoRunHandleSchema } from "@/lib/contracts";

/**
 * @param packet - Minimized incident. Summaries are quoted, not rewritten.
 * @param reason - Why the fixture is being served.
 * @returns A handle whose provenance is `fixture` and whose status is not `completed`.
 * @throws If the handle fails the contract schema.
 * Side effects: none.
 */
export function fixtureRecoveryHandle(packet: CreaoIncidentPacket, reason: string): CreaoRunHandle {
  const analysis = [
    "CREAO did not complete a recovery run.",
    `Snapshot version ${packet.snapshotVersion}.`,
    `Before: ${packet.beforePlanSummary}`,
    `After: ${packet.afterPlanSummary}`,
    packet.infeasibilityReasons.length > 0
      ? `Reasons: ${packet.infeasibilityReasons.join("; ")}.`
      : "No infeasibility reasons were attached.",
    "The deterministic engine must recompute a candidate before anyone approves it.",
  ]
    .join(" ")
    .slice(0, 2_000);

  return creaoRunHandleSchema.parse({
    recoveryRunId: fixtureRunId(packet.workItemId, packet.snapshotVersion),
    providerStatus: "failed",
    analysis,
    evidenceRefs: [...packet.infeasibilityReasons],
    provenance: "fixture",
    fallbackReason: reason,
  });
}

/**
 * @param workItemId - Contract work-item id.
 * @param snapshotVersion - Scenario version on the packet.
 * @returns An id of at most 81 characters.
 * Side effects: none.
 */
export function fixtureRunId(workItemId: string, snapshotVersion: number): string {
  const suffix = String(snapshotVersion).replace(/[^0-9]/g, "") || "0";
  const prefix = "fxcreao-";
  const room = 81 - prefix.length - 1 - suffix.length;
  const slug = workItemId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, Math.max(1, room));
  return `${prefix}${slug}-${suffix}`;
}
