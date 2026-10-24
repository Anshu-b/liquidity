/**
 * @module
 * Selects the Convex gateway for this process.
 *
 * `ConvexHttpClient` is used when `NEXT_PUBLIC_CONVEX_URL` is set.
 * `LIQUIDITY_CONVEX_DRIVER=memory` forces the in-memory gateway even if a URL is set.
 * A deployment that does not export functions is not silently replaced with memory.
 */
import type { ConvexGateway } from "@/lib/api/gateway";
import { createHttpGateway } from "@/app/api/_lib/httpGateway";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";

let selected: Promise<ConvexGateway> | null = null;

/**
 * Returns the process gateway.
 *
 * @returns The HTTP gateway when `NEXT_PUBLIC_CONVEX_URL` is set, unless
 *   `LIQUIDITY_CONVEX_DRIVER=memory`. A missing URL uses memory.
 *   A deployment that does not export the functions is not replaced with memory.
 * @throws Gateway errors on the first real call when the deployment is unreachable.
 * Side effects: none until the first Convex call. Later calls reuse the choice.
 */
export function getGateway(): Promise<ConvexGateway> {
  selected ??= selectGateway();
  return selected;
}

/**
 * Drops the cached gateway so the next call builds a new one.
 *
 * @returns Nothing.
 * Side effects: the following `getGateway` call constructs again. In-flight calls keep the old client.
 */
export function discardProcessGateway(): void {
  selected = null;
}

async function selectGateway(): Promise<ConvexGateway> {
  const driver = process.env.LIQUIDITY_CONVEX_DRIVER;
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (driver === "memory" || !url) {
    if (driver === "http") console.error("convex_url_missing");
    return createMemoryGateway();
  }
  return createHttpGateway(url);
}
