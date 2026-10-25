/**
 * @module
 * CREAO Recovery Investigator client.
 *
 * Live calls use the app API: `POST /runs` and `GET /runs/{id}` on
 * `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`. They do not call
 * `developer.creao.ai`. A failed start returns a fixture handle. A run that
 * was accepted stays `live` when a later poll times out or fails to parse.
 * The proposal is downloaded from the JSON artifact. A `completed` body that
 * is not a Recovery Investigator proposal is returned as fixture.
 * `result.text` is not logged or stored.
 */
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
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
import type { AdapterOptions, FetchLike } from "@/lib/providers/options";
import { resolveLog } from "@/lib/providers/options";
import { CREAO_ATTEMPT_TIMEOUT_MS, readCreaoConfig } from "@/lib/providers/creao/config";
import { fixtureRecoveryHandle, fixtureRunId } from "@/lib/providers/creao/fixture";
import {
  creaoRunId,
  creaoRunObjectSchema,
  creaoRunsListSchema,
  recoveryArtifactUrls,
} from "@/lib/providers/creao/inbound";
import type { CreaoRunObject } from "@/lib/providers/creao/inbound";
import {
  CREAO_CONTENT_FALLBACK,
  incidentRequestBody,
  readRecoveryProposalFromRun,
} from "@/lib/providers/creao/recoveryOutput";

/** Largest artifact body we will parse, in characters. Larger files are a content fallback. */
const ARTIFACT_MAX_CHARS = 64 * 1024;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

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
  const live = selection.mode === "live" && config.apiKey !== null && config.appBaseUrl !== null;
  const apiKey = config.apiKey;
  const appBaseUrl = config.appBaseUrl;

  function reason(): string {
    if (selection.mode === "live" && config.apiKey && !config.agentId) {
      return "CREAO_AGENT_ID is not configured";
    }
    return selection.reason ?? "fixture mode";
  }

  async function call(
    path: string,
    init: RequestInit | undefined,
    retryNetwork: boolean,
  ): Promise<unknown> {
    if (!apiKey || !appBaseUrl) throw new ProviderHttpError("creao", null, false, "network");
    const response = await requestJson({
      provider: "creao",
      url: `${appBaseUrl}${path}`,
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
      retryStatuses: retryNetwork ? [429, 502, 503] : [429],
      fetchImpl: options.fetchImpl,
      createSignal: options.createSignal,
    });
    return response.body;
  }

  function remember(handle: CreaoRunHandle, packet: CreaoIncidentPacket): void {
    runs.set(handle.recoveryRunId, { handle, packet });
    if (handle.externalReference) runs.set(handle.externalReference, { handle, packet });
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
        creaoRunsListSchema.parse(await call("/runs", undefined, true));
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
        remember(handle, parsed);
        return handle;
      }
      try {
        const body = await call(
          "/runs",
          { method: "POST", body: JSON.stringify(incidentRequestBody(parsed)) },
          false,
        );
        const run = creaoRunObjectSchema.parse(body);
        const handle = await handleFromRun(localRunId(), run, parsed, downloadArtifact);
        if (handle.provenance === "fixture") {
          logFixtureFallback(
            "creao",
            "startRecovery",
            handle.fallbackReason ?? CREAO_CONTENT_FALLBACK,
            log,
          );
        }
        remember(handle, parsed);
        return handle;
      } catch (error) {
        const why = failureReason(error);
        logFixtureFallback("creao", "startRecovery", why, log);
        const handle = fixtureRecoveryHandle(parsed, why);
        remember(handle, parsed);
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
          await call(`/runs/${encodeURIComponent(external)}`, undefined, true),
        );
        const localId =
          stored?.handle.recoveryRunId ?? (fitsId(recoveryRunId) ? recoveryRunId : localRunId());
        const handle = await handleFromRun(localId, run, stored?.packet ?? null, downloadArtifact);
        if (handle.provenance === "fixture") {
          logFixtureFallback(
            "creao",
            "getRecovery",
            handle.fallbackReason ?? CREAO_CONTENT_FALLBACK,
            log,
          );
        }
        if (stored?.packet) remember(handle, stored.packet);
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
        if (stored && error instanceof ZodError) {
          return stored.handle;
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

  /**
   * Downloads one recovery artifact.
   *
   * The CREAO URL is requested with the Bearer key and `redirect: "manual"`.
   * A 302 to S3 is followed with no `Authorization` header. Sending the key to
   * S3 returns 400. A bad host, a non-JSON body, or a network error is a miss,
   * not a thrown provider failure.
   *
   * @param url - Artifact URL from `result.artifacts`.
   * @returns The parsed JSON body, or null when this URL cannot be used.
   * Side effects: one or two GETs. The body is not logged.
   */
  async function downloadArtifact(url: string): Promise<unknown | null> {
    if (!apiKey || !appBaseUrl) return null;
    return downloadCreaoArtifact(url, {
      apiKey,
      origin: new URL(appBaseUrl).origin,
      fetchImpl: options.fetchImpl ?? ((input, init) => fetch(input, init)),
      createSignal: options.createSignal,
    });
  }

  return adapter;
}

/**
 * @param recoveryRunId - Local id remembered by this process.
 * @param run - Parsed app-API run.
 * @param packet - Incident from `startRecovery`, when this process still has it.
 * @param download - Fetches one artifact URL. Failures return null.
 * @returns A contract handle. Unusable completed content is fixture, not `completed`.
 * Side effects: may download the recovery artifact. `result.text` is not stored.
 */
async function handleFromRun(
  recoveryRunId: string,
  run: CreaoRunObject,
  packet: CreaoIncidentPacket | null,
  download: (url: string) => Promise<unknown | null>,
): Promise<CreaoRunHandle> {
  const externalReference = creaoRunId(run);
  if (run.status === "completed") {
    const proposal = readRecoveryProposalFromRun(
      {
        artifact: await firstArtifact(run, download),
        text: run.result?.text,
        chatText: run.result?.chatText,
      },
      packet,
    );
    if (!proposal.ok) {
      if (packet) {
        const fixture = fixtureRecoveryHandle(packet, CREAO_CONTENT_FALLBACK);
        return creaoRunHandleSchema.parse({
          ...fixture,
          recoveryRunId,
          externalReference,
          fallbackReason: CREAO_CONTENT_FALLBACK,
        });
      }
      return creaoRunHandleSchema.parse({
        recoveryRunId,
        providerStatus: "failed",
        externalReference,
        analysis: "CREAO did not return a Recovery Investigator proposal.",
        evidenceRefs: [],
        provenance: "fixture",
        fallbackReason: CREAO_CONTENT_FALLBACK,
      });
    }
    return creaoRunHandleSchema.parse({
      recoveryRunId,
      providerStatus: "completed",
      externalReference,
      analysis: proposal.proposal.analysis,
      ...(proposal.proposal.proposedCandidateId
        ? { proposedCandidateId: proposal.proposal.proposedCandidateId }
        : {}),
      evidenceRefs: proposal.proposal.evidence,
      provenance: "live" satisfies ResponseProvenance,
    });
  }

  const status = mapStatus(run.status);
  return creaoRunHandleSchema.parse({
    recoveryRunId,
    providerStatus: status,
    externalReference,
    evidenceRefs: packet ? [...packet.infeasibilityReasons] : [],
    provenance: "live" satisfies ResponseProvenance,
    ...(run.errorCode ? { fallbackReason: `CREAO ${safeCode(run.errorCode)}` } : {}),
  });
}

/**
 * @param status - Connection status.
 * @param verified - True only after `GET /runs` parsed.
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
 * @returns A contract provider status. `completed` is handled before this function.
 * Side effects: none.
 */
function mapStatus(status: string): CreaoRunHandle["providerStatus"] {
  if (status === "cancelled") return "failed";
  if (status === "pending" || status === "running" || status === "failed") return status;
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
 * @param run - A completed run.
 * @param download - Artifact fetch. A miss returns null.
 * @returns The first artifact JSON that downloads, or null.
 * Side effects: GETs matching artifact URLs until one returns JSON.
 */
async function firstArtifact(
  run: CreaoRunObject,
  download: (url: string) => Promise<unknown | null>,
): Promise<unknown | null> {
  for (const url of recoveryArtifactUrls(run.result?.artifacts)) {
    const body = await download(url);
    if (body !== null) return body;
  }
  return null;
}

/** What `downloadCreaoArtifact` needs. The key is not logged. */
interface ArtifactDownload {
  apiKey: string;
  origin: string;
  fetchImpl: FetchLike;
  createSignal?: (timeoutMs: number) => AbortSignal;
}

/**
 * Downloads a CREAO artifact and follows one redirect without the API key.
 *
 * @param url - Artifact URL. The key is sent only when its origin matches `origin`.
 * @param deps - Key, allowed origin, and fetch.
 * @returns Parsed JSON, or null when the download or the body cannot be used.
 * Side effects: HTTP GET. The response body is not logged.
 */
async function downloadCreaoArtifact(url: string, deps: ArtifactDownload): Promise<unknown | null> {
  let artifact: URL;
  try {
    artifact = new URL(url);
  } catch {
    return null;
  }
  if (artifact.origin !== deps.origin) return null;
  const signal = (deps.createSignal ?? ((timeoutMs: number) => AbortSignal.timeout(timeoutMs)))(
    CREAO_ATTEMPT_TIMEOUT_MS,
  );
  let first: Response;
  try {
    first = await deps.fetchImpl(artifact.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${deps.apiKey}`,
      },
      signal,
    });
  } catch {
    return null;
  }
  if (REDIRECT_STATUSES.has(first.status)) {
    const location = first.headers.get("location");
    if (!location) return null;
    let next: URL;
    try {
      next = new URL(location, artifact);
    } catch {
      return null;
    }
    if (next.protocol !== "https:" || !next.hostname.endsWith(".amazonaws.com")) return null;
    let second: Response;
    try {
      second = await deps.fetchImpl(next.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { accept: "application/json" },
        signal,
      });
    } catch {
      return null;
    }
    if (!second.ok) return null;
    return readCappedJson(second);
  }
  if (!first.ok) return null;
  return readCappedJson(first);
}

/**
 * @param response - Artifact response. The body has not been read.
 * @returns Parsed JSON, or null when the body is empty, too large, or not JSON.
 * Side effects: reads the body. The text is not logged.
 */
async function readCappedJson(response: Response): Promise<unknown | null> {
  const text = await response.text();
  if (text.length === 0 || text.length > ARTIFACT_MAX_CHARS) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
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
