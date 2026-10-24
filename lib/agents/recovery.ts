/**
 * @module
 * Builds the minimized CREAO incident packet.
 * The caller supplies the summaries. This function does not read a plan and
 * does not invent a dollar amount.
 */
import type { CreaoIncidentPacket } from "@/lib/contracts";
import { creaoIncidentPacketSchema } from "@/lib/contracts";
import { looksLikeSecret } from "@/lib/providers/redact";

/** Fields the recovery route already knows. Summaries are plain text. */
export interface IncidentPacketInput {
  workItemId: string;
  /** Scenario version that must still match when a live result returns. */
  snapshotVersion: number;
  beforePlanSummary: string;
  afterPlanSummary: string;
  infeasibilityReasons?: readonly string[];
  approvedCandidateIds?: readonly string[];
  allowedActions?: readonly string[];
}

/**
 * Validates a minimized incident packet.
 *
 * @param input - Work item, snapshot version, and summaries the handler computed.
 * @returns The contract packet. Bank identifiers are not added.
 * @throws If an id is invalid or a summary looks like a credential.
 * Side effects: none.
 */
export function buildIncidentPacket(input: IncidentPacketInput): CreaoIncidentPacket {
  const packet = creaoIncidentPacketSchema.parse({
    workItemId: input.workItemId,
    snapshotVersion: input.snapshotVersion,
    beforePlanSummary: input.beforePlanSummary,
    afterPlanSummary: input.afterPlanSummary,
    infeasibilityReasons: [...(input.infeasibilityReasons ?? [])],
    approvedCandidateIds: [...(input.approvedCandidateIds ?? [])],
    allowedActions: [...(input.allowedActions ?? [])],
  });
  const combined = [
    packet.beforePlanSummary,
    packet.afterPlanSummary,
    ...packet.infeasibilityReasons,
    ...packet.allowedActions,
  ].join("\n");
  if (looksLikeSecret(combined)) {
    throw new Error("Incident packet looks like it contains a secret.");
  }
  return packet;
}
