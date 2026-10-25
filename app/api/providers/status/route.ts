/**
 * @module
 * `GET /api/providers/status`.
 * Calls `healthCheck` on each adapter and copies provenance.
 */
import { providerStatusResponseSchema } from "@/lib/contracts";
import { rejectScopedExtensionBearer } from "@/app/api/_lib/extensionGuard";
import { jsonError, jsonOk, newRequestId } from "@/app/api/_lib/http";
import { readAdapterHealth } from "@/app/api/_lib/providerStatus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reports adapter health. `connected` is copied, not assumed. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  try {
    rejectScopedExtensionBearer(request);
    const providers = await readAdapterHealth();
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
