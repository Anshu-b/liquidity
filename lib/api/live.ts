/**
 * @module
 * Browser subscription to the Convex workspace query.
 *
 * This is the one place the client opens a Convex socket. `fetchWorkspace`
 * stays on HTTP. The token in `onUpdate` is the exception the Convex notes
 * describe: a live query cannot ride the HttpOnly cookie.
 */
import { ConvexClient } from "convex/browser";
import { anyApi } from "convex/server";

/**
 * Subscribes to `workspace.getWorkspaceSnapshot`.
 *
 * @param args.url - `NEXT_PUBLIC_CONVEX_URL`. Not a deploy key.
 * @param args.sessionId - Session id from the route header.
 * @param args.sessionToken - Secret. Do not log it. Convex hashes it before reading.
 * @param args.onUpdate - Called with the raw query result whenever a document it read changes.
 * @returns Unsubscribe. Closes the socket.
 * @throws If the client cannot be constructed. Query failures arrive as a rejected first update,
 *   which this function surfaces through `onError` when provided, and otherwise ignores so a
 *   missing deployment does not crash the page.
 * Side effects: opens a WebSocket to the deployment.
 */
export function subscribeWorkspace(args: {
  url: string;
  sessionId: string;
  sessionToken: string;
  onUpdate: (snapshot: unknown) => void;
  onError?: (error: unknown) => void;
}): () => void {
  const client = new ConvexClient(args.url);
  const unsubscribe = client.onUpdate(
    anyApi.workspace.getWorkspaceSnapshot,
    { sessionId: args.sessionId, sessionToken: args.sessionToken },
    (snapshot: unknown) => {
      args.onUpdate(snapshot);
    },
    (error: Error) => {
      args.onError?.(error);
    },
  );
  return () => {
    unsubscribe();
    void client.close();
  };
}
