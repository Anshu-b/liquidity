/**
 * @module
 * CREAO Recovery Investigator client.
 *
 * Live calls use the app API: `POST /runs` and `GET /runs/{id}` on
 * `https://agent.creao.ai/api/v1/apps/{CREAO_AGENT_ID}`. They do not call
 * `developer.creao.ai`. A failed start returns a fixture handle. A run that
 * was accepted stays `live` when a later poll times out or fails to parse.
 * The proposal is the first downloaded JSON artifact that matches the six-field
 * schema. The file name only orders the list. A live `completed`
 * proposal is remembered and later reads do not call CREAO or download the
 * artifact again. The memory is a cache: a caller that already stored CREAO's
 * run id passes it as `externalReference`, and the status URL is that id.
 * A synthetic `creao-<localId>` path is never requested. A status poll is one
 * `GET /runs/{id}` with no inner retry. A 429, a 5xx, a missing artifact, or a
 * failed artifact download on a run CREAO reports completed stays `running` for
 * {@link CREAO_COMPLETED_TRANSIENT_LIMIT} polls before a fixture fallback.
 * A stored live completion is never replaced by that fixture.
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
import { redactSecrets } from "@/lib/providers/redact";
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
  parseProposalDocument,
  readRecoveryProposalFromRun,
} from "@/lib/providers/creao/recoveryOutput";
import type { RecoveryProposal } from "@/lib/providers/creao/recoveryOutput";

/**
 * How many times a completed run may lack a usable artifact and still stay `running`.
 * The next miss falls back to a fixture. The count is polls of this process, not HTTP retries inside one poll.
 */
export const CREAO_COMPLETED_TRANSIENT_LIMIT = 5;

/** Largest artifact body we will parse, in characters. Larger files are a content fallback. */
const ARTIFACT_MAX_CHARS = 64 * 1024;

/**
 * How many JSON artifacts one completed poll will download.
 * Later files in the ordered list are left for a future poll only when nothing
 * parsed. A parsed body that is not a proposal does not keep walking past this cap.
 */
export const CREAO_ARTIFACT_DOWNLOAD_CAP = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const PURPOSE = "Proposes a recovery after a plan is invalidated. Cannot write financial state.";

interface StoredRun {
  handle: CreaoRunHandle;
  /** Incident from `startRecovery`. Null when this process only has a polled handle. */
  packet: CreaoIncidentPacket | null;
  /** Misses after CREAO reported `completed` and the artifact was not usable. */
  transientFailures: number;
  /** True once a poll body said `completed`. A 429 before that does not count toward the fixture fallback. */
  sawCompleted: boolean;
  /** True when another `getRecovery` must not call CREAO. */
  settled: boolean;
}

/** A downloaded artifact, or why the download cannot be parsed yet. */
type ArtifactFetch =
  { kind: "json"; body: unknown } | { kind: "missing" } | { kind: "failed"; status: number | null };

/** What one completed or in-progress run body means. */
type ClassifiedRun =
  | { kind: "handle"; handle: CreaoRunHandle }
  | { kind: "miss"; externalReference: string; reason: string };

/**
 * Builds the recovery adapter.
 *
 * @param options - Environment, fetch, and clock.
 * @returns An adapter. A settled run is remembered on the instance.
 * Side effects: none until a method is called.
 */
export function createCreaoAdapter(options: AdapterOptions = {}): CreaoAdapter {
  const env = options.env ?? process.env;
  const config = readCreaoConfig(env);
  const selection = selectProviderMode(env, config.apiKey);
  const log = resolveLog(options);
  const runs = new Map<string, StoredRun>();
  /** In-flight status polls, keyed by local id plus external id. One HTTP call per key. */
  const statusFlights = new Map<string, Promise<CreaoRunHandle>>();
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
    retryStatuses?: readonly number[],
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
      retryStatuses: retryStatuses ?? (retryNetwork ? [429, 502, 503] : [429]),
      fetchImpl: options.fetchImpl,
      createSignal: options.createSignal,
    });
    return response.body;
  }

  function remember(
    handle: CreaoRunHandle,
    packet: CreaoIncidentPacket | null,
    meta: Pick<StoredRun, "transientFailures" | "sawCompleted" | "settled">,
  ): void {
    const existing = runs.get(handle.recoveryRunId);
    if (
      existing?.settled &&
      existing.handle.provenance === "live" &&
      existing.handle.providerStatus === "completed" &&
      !(handle.provenance === "live" && handle.providerStatus === "completed")
    ) {
      return;
    }
    const row: StoredRun = { handle, packet, ...meta };
    runs.set(handle.recoveryRunId, row);
    if (handle.externalReference) runs.set(handle.externalReference, row);
  }

  function rememberDefault(handle: CreaoRunHandle, packet: CreaoIncidentPacket | null): void {
    remember(handle, packet, {
      transientFailures: 0,
      sawCompleted: handle.providerStatus === "completed",
      settled: handle.provenance === "fixture" || handle.providerStatus === "completed",
    });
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
        rememberDefault(handle, parsed);
        return handle;
      }
      try {
        const body = await call(
          "/runs",
          { method: "POST", body: JSON.stringify(incidentRequestBody(parsed)) },
          false,
        );
        const run = creaoRunObjectSchema.parse(body);
        const recoveryRunId = localRunId();
        const classified = await classifyRun(recoveryRunId, run, parsed, downloadArtifact, log);
        if (classified.kind === "miss") {
          const handle = runningAfterMiss(recoveryRunId, classified, parsed, 1);
          remember(handle, parsed, { transientFailures: 1, sawCompleted: true, settled: false });
          return handle;
        }
        if (classified.handle.provenance === "fixture") {
          logFixtureFallback(
            "creao",
            "startRecovery",
            classified.handle.fallbackReason ?? CREAO_CONTENT_FALLBACK,
            log,
          );
        }
        rememberDefault(classified.handle, parsed);
        return classified.handle;
      } catch (error) {
        const why = failureReason(error);
        logFixtureFallback("creao", "startRecovery", why, log);
        const handle = fixtureRecoveryHandle(parsed, why);
        rememberDefault(handle, parsed);
        return handle;
      }
    },

    async getRecovery(recoveryRunId: string, externalReference?: string): Promise<CreaoRunHandle> {
      const stored = lookupRun(recoveryRunId, externalReference);
      if (stored?.settled) return stored.handle;
      if (!live) {
        if (stored) return stored.handle;
        return missingFixture(recoveryRunId, "No fixture recovery is stored for that id.");
      }
      const external = externalRunId(recoveryRunId, externalReference, stored);
      if (!external) {
        logFixtureFallback("creao", "getRecovery", "CREAO run id is not stored", log);
        return missingFixture(recoveryRunId, "CREAO run id is not stored.");
      }
      const flightKey = `${recoveryRunId}\n${external}`;
      const inflight = statusFlights.get(flightKey);
      if (inflight) return inflight;
      const flight = pollStatus(recoveryRunId, external, stored).finally(() => {
        statusFlights.delete(flightKey);
      });
      statusFlights.set(flightKey, flight);
      return flight;
    },
  };

  /**
   * One status request. Overlapping callers share this promise.
   *
   * @param recoveryRunId - Local id returned to the browser.
   * @param external - CREAO run id. Never a `creao-` local id.
   * @param stored - Cache row, when this process has one.
   * @returns The handle. HTTP failures stay on the cached live handle when one exists.
   * Side effects: one `GET /runs/{external}` and maybe one artifact download.
   */
  async function pollStatus(
    recoveryRunId: string,
    external: string,
    stored: StoredRun | undefined,
  ): Promise<CreaoRunHandle> {
    try {
      const run = creaoRunObjectSchema.parse(
        await call(`/runs/${encodeURIComponent(external)}`, undefined, false, []),
      );
      const localId =
        stored?.handle.recoveryRunId ?? (fitsId(recoveryRunId) ? recoveryRunId : localRunId());
      const packet = stored?.packet ?? null;
      const classified = await classifyRun(localId, run, packet, downloadArtifact, log);
      if (classified.kind === "miss") {
        return settleMiss(localId, classified, stored, packet);
      }
      if (classified.handle.provenance === "fixture") {
        logFixtureFallback(
          "creao",
          "getRecovery",
          classified.handle.fallbackReason ?? CREAO_CONTENT_FALLBACK,
          log,
        );
      }
      rememberDefault(classified.handle, packet);
      return classified.handle;
    } catch (error) {
      if (stored && error instanceof ProviderHttpError) {
        const status = error.status;
        const transient = status === 429 || (status !== null && status >= 500);
        if (stored.sawCompleted && transient) {
          return settleMiss(
            stored.handle.recoveryRunId,
            {
              kind: "miss",
              externalReference: stored.handle.externalReference ?? external,
              reason: `http ${status ?? "error"}`,
            },
            stored,
            stored.packet,
          );
        }
        return creaoRunHandleSchema.parse({
          ...stored.handle,
          providerStatus: error.kind === "timeout" ? "timed_out" : stored.handle.providerStatus,
          provenance: "live",
          fallbackReason: failureReason(error),
        });
      }
      if (stored && error instanceof ZodError) return stored.handle;
      const why = failureReason(error);
      logFixtureFallback("creao", "getRecovery", why, log);
      return missingFixture(recoveryRunId, why);
    }
  }

  /**
   * @param recoveryRunId - Id the caller asked for.
   * @param externalReference - CREAO run id from Convex, when the caller has it.
   * @returns The cache row for the local id or the external id.
   * Side effects: none.
   */
  function lookupRun(
    recoveryRunId: string,
    externalReference: string | undefined,
  ): StoredRun | undefined {
    return runs.get(recoveryRunId) ?? (externalReference ? runs.get(externalReference) : undefined);
  }

  /**
   * Counts one transient miss on a completed run.
   *
   * @param recoveryRunId - Local id.
   * @param miss - Why the artifact is not usable yet. The reason is not a response body.
   * @param stored - Earlier polls, when this process has them.
   * @param packet - Incident from `startRecovery`.
   * @returns `running` until the limit, then a fixture. A stored live completion is left in place.
   * Side effects: updates the in-memory run. Does not call CREAO.
   */
  function settleMiss(
    recoveryRunId: string,
    miss: Extract<ClassifiedRun, { kind: "miss" }>,
    stored: StoredRun | undefined,
    packet: CreaoIncidentPacket | null,
  ): CreaoRunHandle {
    if (
      stored?.settled &&
      stored.handle.provenance === "live" &&
      stored.handle.providerStatus === "completed"
    ) {
      return stored.handle;
    }
    const next = (stored?.transientFailures ?? 0) + 1;
    if (packet && next <= CREAO_COMPLETED_TRANSIENT_LIMIT) {
      const handle = runningAfterMiss(recoveryRunId, miss, packet, next);
      remember(handle, packet, { transientFailures: next, sawCompleted: true, settled: false });
      return handle;
    }
    if (packet) {
      const fixture = exhaustedFixture(recoveryRunId, miss.externalReference, packet);
      remember(fixture, packet, {
        transientFailures: next,
        sawCompleted: true,
        settled: true,
      });
      logFixtureFallback(
        "creao",
        "getRecovery",
        fixture.fallbackReason ?? CREAO_CONTENT_FALLBACK,
        log,
      );
      return fixture;
    }
    const handle = creaoRunHandleSchema.parse({
      recoveryRunId,
      providerStatus: next <= CREAO_COMPLETED_TRANSIENT_LIMIT ? "running" : "failed",
      externalReference: miss.externalReference,
      evidenceRefs: [],
      provenance: next <= CREAO_COMPLETED_TRANSIENT_LIMIT ? "live" : "fixture",
      fallbackReason: retryReason(miss.reason, next),
    });
    remember(handle, null, {
      transientFailures: next,
      sawCompleted: true,
      settled: next > CREAO_COMPLETED_TRANSIENT_LIMIT,
    });
    if (handle.provenance === "fixture") {
      logFixtureFallback(
        "creao",
        "getRecovery",
        handle.fallbackReason ?? CREAO_CONTENT_FALLBACK,
        log,
      );
    }
    return handle;
  }

  /**
   * Downloads one recovery artifact.
   *
   * The CREAO URL is requested with the Bearer key and `redirect: "manual"`.
   * A 302 to S3 is followed with no `Authorization` header. Sending the key to
   * S3 returns 400. A bad host, a non-JSON body, or a network error is a miss,
   * not a thrown provider failure.
   *
   * @param url - Artifact URL from `result.artifacts`.
   * @returns Parsed JSON, or a failure that stays retryable.
   * Side effects: one or two GETs. The body is not logged.
   */
  async function downloadArtifact(url: string): Promise<ArtifactFetch> {
    if (!apiKey || !appBaseUrl) return { kind: "failed", status: null };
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
 * @param download - Fetches one artifact URL.
 * @param log - Receives warnings. `result.text` is not written here.
 * @returns A handle, or a miss when CREAO says completed and the artifact is not in hand.
 * Side effects: may download the recovery artifact. `result.text` is not stored.
 */
async function classifyRun(
  recoveryRunId: string,
  run: CreaoRunObject,
  packet: CreaoIncidentPacket | null,
  download: (url: string) => Promise<ArtifactFetch>,
  log: (message: string) => void,
): Promise<ClassifiedRun> {
  const externalReference = creaoRunId(run);
  if (run.status === "completed") {
    const artifact = await firstArtifact(run, packet, download);
    const proposal =
      artifact.kind === "valid"
        ? { ok: true as const, proposal: artifact.proposal }
        : readRecoveryProposalFromRun(
            { text: run.result?.text, chatText: run.result?.chatText },
            packet,
          );
    if (!proposal.ok && artifact.kind !== "invalid") {
      const reason =
        artifact.kind === "failed"
          ? `artifact download failed${artifact.status === null ? "" : ` http ${artifact.status}`}`
          : "artifact missing";
      return { kind: "miss", externalReference, reason };
    }
    if (!proposal.ok) {
      if (packet) {
        const fixture = fixtureRecoveryHandle(packet, CREAO_CONTENT_FALLBACK);
        return {
          kind: "handle",
          handle: creaoRunHandleSchema.parse({
            ...fixture,
            recoveryRunId,
            externalReference,
            fallbackReason: CREAO_CONTENT_FALLBACK,
          }),
        };
      }
      return {
        kind: "handle",
        handle: creaoRunHandleSchema.parse({
          recoveryRunId,
          providerStatus: "failed",
          externalReference,
          analysis: "CREAO did not return a Recovery Investigator proposal.",
          evidenceRefs: [],
          provenance: "fixture",
          fallbackReason: CREAO_CONTENT_FALLBACK,
        }),
      };
    }
    for (const warning of proposal.proposal.warnings ?? []) {
      log(redactSecrets(`[liquidity] creao recovery warning: ${warning}`));
    }
    return {
      kind: "handle",
      handle: creaoRunHandleSchema.parse({
        recoveryRunId,
        providerStatus: "completed",
        externalReference,
        analysis: proposal.proposal.analysis,
        failureCause: proposal.proposal.failureCause,
        comparison: proposal.proposal.comparison,
        proposal: proposal.proposal.proposal,
        evidence: proposal.proposal.evidence,
        nextQuestion: proposal.proposal.nextQuestion,
        ...(proposal.proposal.proposedCandidateId
          ? { proposedCandidateId: proposal.proposal.proposedCandidateId }
          : {}),
        ...(proposal.proposal.recommendedCandidateId && proposal.proposal.recommendationSource
          ? {
              recommendedCandidateId: proposal.proposal.recommendedCandidateId,
              recommendationSource: proposal.proposal.recommendationSource,
            }
          : {}),
        ...(proposal.proposal.warnings ? { warnings: proposal.proposal.warnings } : {}),
        evidenceRefs: proposal.proposal.evidence,
        provenance: "live" satisfies ResponseProvenance,
      }),
    };
  }

  const status = mapStatus(run.status);
  return {
    kind: "handle",
    handle: creaoRunHandleSchema.parse({
      recoveryRunId,
      providerStatus: status,
      externalReference,
      evidenceRefs: packet ? [...packet.infeasibilityReasons] : [],
      provenance: "live" satisfies ResponseProvenance,
      ...(run.errorCode ? { fallbackReason: `CREAO ${safeCode(run.errorCode)}` } : {}),
    }),
  };
}

/**
 * @param recoveryRunId - Local id.
 * @param miss - Transient reason. It may include an HTTP status and must not include a body.
 * @param packet - Incident used for the evidence list.
 * @param attempt - 1-based miss count.
 * @returns A live `running` handle.
 * Side effects: none.
 */
function runningAfterMiss(
  recoveryRunId: string,
  miss: Extract<ClassifiedRun, { kind: "miss" }>,
  packet: CreaoIncidentPacket,
  attempt: number,
): CreaoRunHandle {
  return creaoRunHandleSchema.parse({
    recoveryRunId,
    providerStatus: "running",
    externalReference: miss.externalReference,
    evidenceRefs: [...packet.infeasibilityReasons],
    provenance: "live" satisfies ResponseProvenance,
    fallbackReason: retryReason(miss.reason, attempt),
  });
}

/**
 * @param recoveryRunId - Local id.
 * @param externalReference - CREAO run id.
 * @param packet - Incident quoted by the fixture note.
 * @returns A fixture handle after the transient limit. Not a finished sponsor run.
 * Side effects: none.
 */
function exhaustedFixture(
  recoveryRunId: string,
  externalReference: string,
  packet: CreaoIncidentPacket,
): CreaoRunHandle {
  const fixture = fixtureRecoveryHandle(packet, CREAO_CONTENT_FALLBACK);
  return creaoRunHandleSchema.parse({
    ...fixture,
    recoveryRunId,
    externalReference,
    fallbackReason: CREAO_CONTENT_FALLBACK,
  });
}

/**
 * @param reason - Short cause such as `artifact missing` or `http 429`.
 * @param attempt - 1-based miss count.
 * @returns A fallback string the poller can read. `429` stays in the text so the wait can grow.
 * Side effects: none.
 */
function retryReason(reason: string, attempt: number): string {
  return `retryable: ${reason} (${attempt}/${CREAO_COMPLETED_TRANSIENT_LIMIT})`;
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

/** What a completed run's JSON artifacts yielded. `result.text` is not included. */
type ArtifactScan =
  | { kind: "valid"; proposal: RecoveryProposal }
  | { kind: "missing" }
  | { kind: "invalid" }
  | { kind: "failed"; status: number | null };

/**
 * @param id - Candidate run id.
 * @returns True for ids this process minted (`creao-` or `fxcreao-`). Those are not CREAO's ids.
 * Side effects: none.
 */
function isLocalCreaoId(id: string): boolean {
  return id.startsWith("creao-") || id.startsWith("fxcreao-");
}

/**
 * Chooses the id CREAO will accept on `GET /runs/{id}`.
 *
 * @param recoveryRunId - Local id, or the external id when the caller has only that.
 * @param externalReference - Stored CREAO run id, when the caller passed one.
 * @param stored - Cache row. Its `externalReference` is used when the argument is absent.
 * @returns The CREAO run id, or null when the only id is a synthetic local id.
 * Side effects: none. Does not build a URL.
 */
function externalRunId(
  recoveryRunId: string,
  externalReference: string | undefined,
  stored: StoredRun | undefined,
): string | null {
  const fromCaller = externalReference?.trim();
  if (fromCaller && !isLocalCreaoId(fromCaller)) return fromCaller;
  const fromStored = stored?.handle.externalReference;
  if (fromStored && !isLocalCreaoId(fromStored)) return fromStored;
  if (!isLocalCreaoId(recoveryRunId)) return recoveryRunId;
  return null;
}

/**
 * @param recoveryRunId - Id the caller asked for.
 * @param fallbackReason - Safe sentence. It does not include a response body.
 * @returns A failed fixture handle. Not a sponsor result.
 * Side effects: none.
 */
function missingFixture(recoveryRunId: string, fallbackReason: string): CreaoRunHandle {
  return creaoRunHandleSchema.parse({
    recoveryRunId: fitsId(recoveryRunId) ? recoveryRunId : fixtureRunId("missing", 0),
    providerStatus: "failed",
    evidenceRefs: [],
    provenance: "fixture",
    fallbackReason,
  });
}

/**
 * @param run - A completed run.
 * @param packet - Incident used to accept `proposedCandidateId`, or null.
 * @param download - Artifact fetch.
 * @returns The first artifact that validates, or why none did.
 *   A transport failure stays retryable even when another file parsed and failed the schema.
 *   At most {@link CREAO_ARTIFACT_DOWNLOAD_CAP} URLs are fetched.
 * Side effects: GETs artifact URLs until one proposal validates or the cap is reached.
 */
async function firstArtifact(
  run: CreaoRunObject,
  packet: CreaoIncidentPacket | null,
  download: (url: string) => Promise<ArtifactFetch>,
): Promise<ArtifactScan> {
  const urls = recoveryArtifactUrls(run.result?.artifacts, packet?.workItemId).slice(
    0,
    CREAO_ARTIFACT_DOWNLOAD_CAP,
  );
  if (urls.length === 0) return { kind: "missing" };
  let failed: { status: number | null } | null = null;
  let parsedInvalid = false;
  for (const url of urls) {
    const body = await download(url);
    if (body.kind === "failed") {
      failed = body;
      continue;
    }
    if (body.kind !== "json") continue;
    const proposal = readRecoveryProposalFromRun({ artifact: body.body }, packet);
    if (proposal.ok) return { kind: "valid", proposal: proposal.proposal };
    parsedInvalid = true;
  }
  if (failed) return { kind: "failed", status: failed.status };
  if (parsedInvalid) return { kind: "invalid" };
  return { kind: "missing" };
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
 * @returns Parsed JSON, or a failed download. The response body is not logged.
 * Side effects: HTTP GET.
 */
async function downloadCreaoArtifact(url: string, deps: ArtifactDownload): Promise<ArtifactFetch> {
  let artifact: URL;
  try {
    artifact = new URL(url);
  } catch {
    return { kind: "failed", status: null };
  }
  if (artifact.origin !== deps.origin) return { kind: "failed", status: null };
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
    return { kind: "failed", status: null };
  }
  if (REDIRECT_STATUSES.has(first.status)) {
    const location = first.headers.get("location");
    if (!location) return { kind: "failed", status: first.status };
    let next: URL;
    try {
      next = new URL(location, artifact);
    } catch {
      return { kind: "failed", status: first.status };
    }
    if (next.protocol !== "https:" || !next.hostname.endsWith(".amazonaws.com")) {
      return { kind: "failed", status: first.status };
    }
    let second: Response;
    try {
      second = await deps.fetchImpl(next.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { accept: "application/json" },
        signal,
      });
    } catch {
      return { kind: "failed", status: null };
    }
    if (!second.ok) return { kind: "failed", status: second.status };
    const body = await readCappedJson(second);
    return body === null ? { kind: "failed", status: second.status } : { kind: "json", body };
  }
  if (!first.ok) return { kind: "failed", status: first.status };
  const body = await readCappedJson(first);
  return body === null ? { kind: "failed", status: first.status } : { kind: "json", body };
}

/**
 * @param response - Artifact response. The body has not been read.
 * @returns Parsed JSON, or null when the body is empty, too large, or not JSON.
 * Side effects: reads the body. The text is not logged.
 */
async function readCappedJson(response: Response): Promise<unknown | null> {
  const text = await response.text();
  if (text.length === 0 || text.length > ARTIFACT_MAX_CHARS) return null;
  return parseProposalDocument(text);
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
