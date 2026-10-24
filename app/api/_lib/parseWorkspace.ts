/**
 * @module
 * Turns a Convex workspace document into the gateway type.
 * Field paths may be logged. Values are not, so a balance cannot land in a log line.
 */
import { z } from "zod";
import {
  scenarioEventSchema,
  workspaceSnapshotSchema,
  type WorkspaceSnapshot,
} from "@/lib/contracts";
import { idSchema } from "@/lib/contracts";
import type { GatewayWorkspace } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";

const storedWorkspaceSchema = workspaceSnapshotSchema
  .omit({ requestId: true })
  .extend({
    scenarioEvents: z.array(
      z
        .object({
          id: idSchema,
          event: scenarioEventSchema,
          snapshotVersion: z.number().int().nonnegative(),
          insertedAt: z.string().min(1),
        })
        .strict(),
    ),
    auditChainIntact: z.boolean(),
  })
  .strict();

/**
 * Parses the Convex workspace query.
 *
 * @param raw - `getWorkspaceSnapshot` result. Cents are integers.
 * @returns The snapshot the HTTP route can project, plus scenario events.
 * @throws GatewayCallError `INVALID_INPUT` when the document is not the contract.
 * Side effects: logs schema paths on failure. Does not log amounts.
 */
export function parseGatewayWorkspace(raw: unknown): GatewayWorkspace {
  const parsed = storedWorkspaceSchema.safeParse(raw);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join(".")).slice(0, 8);
    console.error("workspace_parse", paths.join(","));
    throw new GatewayCallError("INVALID_INPUT", "Workspace snapshot did not match the contract.");
  }
  const { scenarioEvents, auditChainIntact, ...snapshot } = parsed.data;
  return {
    snapshot: snapshot satisfies Omit<WorkspaceSnapshot, "requestId">,
    scenarioEvents,
    auditChainIntact,
  };
}
