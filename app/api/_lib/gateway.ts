/**
 * @module
 * Selects the Convex gateway for this process.
 *
 * `ConvexHttpClient` is used when `NEXT_PUBLIC_CONVEX_URL` points at a deployment
 * that exports the functions. A deployment that answers "Could not find public
 * function" falls back to the in-memory `convex-test` gateway. That fallback
 * is not a deploy and does not mark a provider connected.
 */
import type { ConvexGateway } from "@/lib/api/gateway";
import { createHttpGateway, deploymentHasFunctions } from "@/app/api/_lib/httpGateway";
import { createMemoryGateway } from "@/app/api/_lib/memoryGateway";

let selected: Promise<ConvexGateway> | null = null;

/**
 * Returns the process gateway.
 *
 * @returns The HTTP gateway when the deployment has the functions, otherwise memory.
 * Side effects: one probe query the first time the URL is set. Later calls reuse it.
 */
export function getGateway(): Promise<ConvexGateway> {
  selected ??= selectGateway();
  return selected;
}

async function selectGateway(): Promise<ConvexGateway> {
  const driver = process.env.LIQUIDITY_CONVEX_DRIVER;
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (driver === "memory" || !url) return createMemoryGateway();
  if (driver === "http") return createHttpGateway(url);
  const ready = await deploymentHasFunctions(url);
  if (!ready) {
    console.error("convex_functions_missing");
    return createMemoryGateway();
  }
  return createHttpGateway(url);
}
