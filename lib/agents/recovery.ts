/**
 * @module
 * Incident packet builder. Agent D fills this in from a real invalidated plan.
 * The stub does not synthesize an incident.
 */
import type { CreaoIncidentPacket } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * @param _workItemId - Work item whose plan was invalidated.
 * @param _snapshotVersion - Version that must still match when a CREAO result returns.
 * @returns A minimized packet. No bank identifiers.
 * @throws Always, until Agent D replaces this stub.
 * Side effects: none.
 */
export function buildIncidentPacket(
  _workItemId: string,
  _snapshotVersion: number,
): CreaoIncidentPacket {
  return notImplemented("lib/agents/recovery.ts");
}
