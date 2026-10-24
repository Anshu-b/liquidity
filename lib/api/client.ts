/**
 * @module
 * Browser client for the BFF. Agent E implements the fetch calls.
 * The stub throws. The placeholder pages do not call it; they read fixtures.
 */
import type { WorkspaceSnapshot } from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/**
 * Loads the current session's workspace through `/api/workspace`.
 *
 * @returns The snapshot schema's output.
 * @throws Always, until Agent E replaces this stub.
 * Side effects: none in the stub. The implementation may fetch with credentials
 * included so the HttpOnly cookie is sent. It must not read Convex from the browser.
 */
export function fetchWorkspace(): Promise<WorkspaceSnapshot> {
  return notImplemented("lib/api/client.ts");
}
