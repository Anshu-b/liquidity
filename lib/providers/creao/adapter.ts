/**
 * @module
 * CREAO Recovery Investigator client.
 *
 * Live calls use `POST /v2/runs` and `GET /v2/runs/{run_id}` on
 * `https://developer.creao.ai`. They do not fall back to `/v1`. A failed start
 * returns a fixture handle with `providerStatus: "failed"`. A run that was
 * accepted stays `live` even when a later poll times out.
 */
import { randomUUID } from "node:crypto";
import type {
  CreaoAdapter,
  CreaoIncidentPacket,
  CreaoRunHandle,
  ProviderCapabilities,
  ProviderHealth,
} from "@/lib/contracts";
import { creaoIncidentPacketSchema, creaoRunHandleSchema } from "@/lib/contracts";
import type { ResponseProvenance } from "@/lib/contracts";
import { ProviderHttpError } from "@/lib/providers/errors";
import { logFixtureFallback, requestJson } from "@/lib/providers/http";
import { selectProviderMode } from "@/lib/providers/mode";
import type { AdapterOptions } from "@/lib/providers/options";
import { resolveLog } from "@/lib/providers/options";
import { CREAO_ATTEMPT_TIMEOUT_MS, readCreaoConfig } from "@/lib/providers/creao/config";
import { fixtureRecoveryHandle, fixtureRunId } from "@/lib/providers/creao/fixture";
import {
  creaoMeSchema,
  creaoResultText,
  creaoRunId,
  creaoRunObjectSchema,
} from "@/lib/providers/creao/inbound";

const PURPOSE = "Proposes a recovery after a plan is invalidated. Cannot write financial state.";

interface StoredRun {
  handle: CreaoRunHandle;
  packet: CreaoIncidentPacket;
}

/**
 * Builds the recovery adapter.
 *
 * @param options - Environment, fetch, and clock.
 * @returns An adapter. Runs accepted in this process are remembered on the instance.
 * Side effects: none until a method is called.
 */
export function createCreaoAdapter(options: AdapterOptions = {}): CreaoAdapter {
  const env = options.env ?? process.env;
  const config = readCreaoConfig(env);
  const selection = selectProviderMode(env, config.apiKey);
  const log = resolveLog(options);
  const runs = new Map<string, StoredRun>();
  let healthCache: ProviderHealth | null = null;
  const live = selection.mode === "live" && config.apiKey !== null;
  const apiKey = config.apiKey;

  function reason(): string {
    return selection.reason ?? "fixture mode";
  }

  async function call(
    path: string,
    init: RequestInit | undefined,
    retryNetwork: boolean,
  ): Promise<unknown> {
    if (!apiKey) throw new ProviderHttpError("creao", null, false, "network");
    const response = await requestJson({
      provider: "creao",
      url: `${config.baseUrl}${path}`,
      init: {
        ...init,
        headers: {
          accept: "application/json",
          authorization: `Bearer ${apiKey}`,
          ...(init?.body ? { "content-type": "application/json" } : {}),
          ...headersRecord(init?.headers),
        },
      },
      attemptTimeoutMs: CREAO_ATTEMPT_TIMEOUT_MS,
      totalBudgetMs: options.totalBudgetMs,
      retryNetwork,
      retryStatuses: retryNetwork ? [429, 503] : [429, 503],
      fetchImpl: options.fetchImpl,
      createSignal: options.createSignal,
    });
    return response.body;
  }

  const adapter: CreaoAdapter = {
    getCapabilities(): ProviderCapabilities {
      return {
        provider: "creao",
        operations: ["startRecovery", "getRecovery"],
        enabled: live,
      };
    },

    async healthCheck(): Promise<ProviderHealth> {
      if (healthCache) return healthCache;
      if (!live) {
        healthCache = health("not_configured", false, "fixture", reason());
        return healthCache;
      }
      try {
        creaoMeSchema.parse(await call("/v2/me", undefined, true));
        healthCache = health("connected", true, "live");
      } catch (error) {
        healthCache = health("failed", false, "live", failureReason(error));
      }
      return healthCache;
    },

    async startRecovery(packet: CreaoIncidentPacket): Promise<CreaoRunHandle> {
      const parsed = creaoIncidentPacketSchema.parse(packet);
      if (!live) {
        const handle = fixtureRecoveryHandle(parsed, reason());
        runs.set(handle.recoveryRunId, { handle, packet: parsed });
        return handle;
      }
      try {
        const body = await call(
          "/v2/runs",
          {
            method: "POST",
            body: JSON.stringify({
              agent_id: config.agentId,
              input: {
                task: "Investigate this invalidated funding plan and propose a recovery. Do not move money.",
                ...parsed,
              },
            }),
          },
          false,
        );
        const run = creaoRunObjectSchema.parse(body);
        const handle = creaoRunHandleSchema.parse({
          recoveryRunId: localRunId(),
          providerStatus: mapStatus(run.status),
          externalReference: creaoRunId(run),
          ...(creaoResultText(run) ? { analysis: creaoResultText(run) } : {}),
          evidenceRefs: [...parsed.infeasibilityReasons],
          provenance: "live" satisfies ResponseProvenance,
        });
        runs.set(handle.recoveryRunId, { handle, packet: parsed });
        if (handle.externalReference)
          runs.set(handle.externalReference, { handle, packet: parsed });
        return handle;
      } catch (error) {
        const why = failureReason(error);
        logFixtureFallback("creao", "startRecovery", why, log);
        const handle = fixtureRecoveryHandle(parsed, why);
        runs.set(handle.recoveryRunId, { handle, packet: parsed });
        return handle;
      }
    },

    async getRecovery(recoveryRunId: string): Promise<CreaoRunHandle> {
      const stored = runs.get(recoveryRunId);
      if (stored && stored.handle.provenance === "fixture") return stored.handle;
      if (!live) {
        if (stored) return stored.handle;
        return creaoRunHandleSchema.parse({
          recoveryRunId: fitsId(recoveryRunId) ? recoveryRunId : fixtureRunId("missing", 0),
          providerStatus: "failed",
          evidenceRefs: [],
          provenance: "fixture",
          fallbackReason: "No fixture recovery is stored for that id.",
        });
      }
      const external = stored?.handle.externalReference ?? recoveryRunId;
      try {
        const run = creaoRunObjectSchema.parse(
          await call(`/v2/runs/${encodeURIComponent(external)}`, undefined, true),
        );
        const status = mapStatus(run.status);
        const handle = creaoRunHandleSchema.parse({
          recoveryRunId:
            stored?.handle.recoveryRunId ?? (fitsId(recoveryRunId) ? recoveryRunId : localRunId()),
          providerStatus: status,
          externalReference: creaoRunId(run),
          ...(creaoResultText(run) ? { analysis: creaoResultText(run) } : {}),
          evidenceRefs: stored ? [...stored.packet.infeasibilityReasons] : [],
          provenance: "live" satisfies ResponseProvenance,
          ...(run.error?.code ? { fallbackReason: `CREAO ${safeCode(run.error.code)}` } : {}),
        });
        const packet = stored?.packet;
        if (packet) {
          runs.set(handle.recoveryRunId, { handle, packet });
          if (handle.externalReference) runs.set(handle.externalReference, { handle, packet });
        }
        return handle;
      } catch (error) {
        if (stored && error instanceof ProviderHttpError) {
          return creaoRunHandleSchema.parse({
            ...stored.handle,
            providerStatus: error.kind === "timeout" ? "timed_out" : stored.handle.providerStatus,
            provenance: "live",
            fallbackReason: failureReason(error),
          });
        }
        const why = failureReason(error);
        logFixtureFallback("creao", "getRecovery", why, log);
        return creaoRunHandleSchema.parse({
          recoveryRunId: fitsId(recoveryRunId) ? recoveryRunId : fixtureRunId("missing", 0),
          providerStatus: "failed",
          evidenceRefs: [],
          provenance: "fixture",
          fallbackReason: why,
        });
      }
    },
  };

  return adapter;
}

/**
 * @param status - Connection status.
 * @param verified - True only after `GET /v2/me` parsed.
 * @param provenance - `fixture` when no call was made.
 * @param fallbackReason - Safe explanation.
 * @returns Provider health.
 * Side effects: none.
 */
function health(
  status: ProviderHealth["status"],
  verified: boolean,
  provenance: ResponseProvenance,
  fallbackReason?: string,
): ProviderHealth {
  return {
    name: "creao",
    status,
    purpose: PURPOSE,
    liveCallVerified: verified,
    provenance,
    ...(verified ? { lastVerifiedAt: new Date().toISOString() } : {}),
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

/**
 * @param status - CREAO status. `cancelled` has no contract value, so it becomes `failed`.
 * @returns A contract provider status. `completed` is returned only for a live parse.
 * Side effects: none.
 */
function mapStatus(status: string): CreaoRunHandle["providerStatus"] {
  if (status === "cancelled") return "failed";
  if (
    status === "pending" ||
    status === "running" ||
    status === "completed" ||
    status === "failed"
  ) {
    return status;
  }
  return "failed";
}

/**
 * @param error - HTTP or Zod failure.
 * @returns A short reason. Zod failures do not include the response body.
 * Side effects: none.
 */
function failureReason(error: unknown): string {
  if (error instanceof ProviderHttpError) return error.message;
  return "CREAO response did not match the expected JSON shape.";
}

/**
 * @param code - Provider error code.
 * @returns The code when it is a short token, otherwise `ERROR`.
 * Side effects: none.
 */
function safeCode(code: string): string {
  return /^[A-Z0-9_]{1,40}$/.test(code) ? code : "ERROR";
}

/**
 * @param value - Candidate id.
 * @returns True when it matches the contract id pattern.
 * Side effects: none.
 */
function fitsId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(value);
}

/**
 * @returns A new local run id.
 * Side effects: none.
 */
function localRunId(): string {
  return `creao-${randomUUID()}`;
}

/**
 * @param headers - Fetch headers.
 * @returns A plain record. Authorization from the caller is not copied.
 * Side effects: none.
 */
function headersRecord(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers || headers instanceof Headers) return {};
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  const copy = { ...headers };
  delete copy.authorization;
  delete copy.Authorization;
  return copy;
}
