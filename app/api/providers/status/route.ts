/**
 * @module
 * `GET /api/providers/status`.
 * Calls `healthCheck` on each adapter and copies provenance.
 */
import type { ProviderHealth } from "@/lib/contracts";
import { providerStatusResponseSchema } from "@/lib/contracts";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { getGateway } from "@/app/api/_lib/gateway";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { applyStoredClaudeVerification, readAdapterHealth } from "@/app/api/_lib/providerStatus";
import { requireSession } from "@/app/api/_lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reports adapter health. `connected` is copied, not assumed. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const providers = await withStoredClaudeCall(await readAdapterHealth());
    const body = providerStatusResponseSchema.parse({
      providers: providers.map((provider) => ({
        name: provider.name,
        status: provider.status,
        purpose: provider.purpose,
        ...(provider.lastVerifiedAt ? { lastVerifiedAt: provider.lastVerifiedAt } : {}),
        ...(provider.provenance ? { provenance: provider.provenance } : {}),
        ...(provider.fallbackReason ? { fallbackReason: provider.fallbackReason } : {}),
      })),
      requestId,
    });
    return jsonOk(body);
  } catch (error) {
    return jsonError(error, requestId);
  }
}

/**
 * Uses a completed Claude provider run from this session when the process is cold.
 *
 * @param rows - Adapter health for this process.
 * @returns `rows` unchanged when the cookie is missing or the workspace read fails.
 *   A stored completion sets Claude to `live` and keeps that run's timestamp.
 * Side effects: one workspace read when a demo session cookie is present.
 */
async function withStoredClaudeCall(rows: ProviderHealth[]): Promise<ProviderHealth[]> {
  try {
    const gateway = await getGateway();
    const opened = await requireSession(gateway);
    const workspace = await gateway.getWorkspace(opened.session);
    return applyStoredClaudeVerification(rows, workspace.snapshot.providerStatuses);
  } catch {
    return rows;
  }
}
