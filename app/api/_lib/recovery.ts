/**
 * @module
 * CREAO recovery. `startRecovery` returns immediately and stores CREAO's run id.
 * `GET /api/recovery` can finish the run on a process that has never seen it.
 * `follow()` is scheduled with `after()` so a warm process can keep polling, and
 * a correct read does not depend on that callback. In-memory maps are caches.
 * A live `completed` proposal is stored in Convex and later reads return it
 * without calling CREAO. A status poll is at most one CREAO call per interval.
 */
import { after } from "next/server";
import {
  CREAO_BACKGROUND_BUDGET_MS,
  CREAO_POLL_INTERVAL_MS,
  type CreaoAdapter,
  type CreaoIncidentPacket,
  type CreaoRunHandle,
  type RecoveryStatusResponse,
  type StartRecoveryResponse,
  type StoredRecoveryResult,
} from "@/lib/contracts";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { creaoPollDelayMs } from "@/lib/api/recoveryPoll";
import { labelCandidateRecommendation } from "@/lib/providers/creao/recoveryOutput";
import { getAdapters } from "@/app/api/_lib/adapters";
import { buildRecoveryPacket } from "@/app/api/_lib/recoveryPacket";
import { recomputePlan } from "@/app/api/_lib/planning";

interface TrackedRecovery {
  sessionId: string;
  snapshotVersion: number;
  recoveryRunId: string;
  providerRunId: string;
  /** CREAO's run id. The status URL uses this, not `recoveryRunId`. */
  externalReference?: string;
  packet: CreaoIncidentPacket;
  /** True when this process observed the snapshot version at start. */
  watchSnapshot: boolean;
  dropped: boolean;
  /** Consecutive polls whose fallback mentioned HTTP 429. */
  pollStreak: number;
}

interface PollHit {
  handle: CreaoRunHandle;
  /** True when this call performed the status read. A shared or cached hit is false. */
  fresh: boolean;
}

interface PollLease {
  at: number;
  /** How long this result may be reused, in milliseconds. Matches the poll delay. */
  quietMs: number;
  handle?: CreaoRunHandle;
  inflight?: Promise<CreaoRunHandle>;
}

const tracks = new Map<string, TrackedRecovery>();
const leases = new Map<string, PollLease>();
const settlements = new Map<string, Promise<void>>();
const watches = new Set<Promise<void>>();

/**
 * True when CREAO itself finished a live run.
 *
 * @param handle - Adapter handle. `analysis` is not inspected for a plan.
 * @returns False for fixture provenance and for every status other than `completed`.
 * Side effects: none.
 */
export function recoveryIsFinished(handle: CreaoRunHandle): boolean {
  return handle.provenance === "live" && handle.providerStatus === "completed";
}

/**
 * Starts a recovery and returns without waiting for the poll loop.
 *
 * @param input.gateway - Convex gateway.
 * @param input.session - Cookie session.
 * @param input.workItemId - Work item in this session.
 * @param input.expectedSnapshotVersion - Counter that must still match when a live result returns.
 * @param input.httpRequestId - Id stored on the provider-run row.
 * @param input.creao - Adapter. Defaults to the process instance.
 * @returns `pending` or `failed`, plus provenance. Not a funding plan.
 * @throws GatewayCallError when the work item is missing or the counter is stale.
 * Side effects: `startRecovery`, a pending provider run, a recovery row that includes
 *   `externalReference` when CREAO returned one, and a background poll scheduled with `after()`.
 */
export async function beginRecovery(input: {
  gateway: ConvexGateway;
  session: GatewaySession;
  workItemId: string;
  expectedSnapshotVersion: number;
  httpRequestId: string;
  creao?: CreaoAdapter;
}): Promise<StartRecoveryResponse> {
  const workspace = await input.gateway.getWorkspace(input.session);
  if (workspace.snapshot.snapshotVersion !== input.expectedSnapshotVersion) {
    throw new GatewayCallError("STALE_VERSION", "Snapshot version is stale.");
  }
  const work = workspace.snapshot.workItems.find((item) => item.id === input.workItemId);
  if (!work) throw new GatewayCallError("INVALID_INPUT", "Work item is not in this session.");
  const packet = buildRecoveryPacket(workspace, input.workItemId);
  const started = await input.gateway.startProviderRun(input.session, {
    provider: "creao",
    operation: "startRecovery",
    requestId: input.httpRequestId,
  });
  if (!started.ok) throw new GatewayCallError(started.code, started.message);
  const creao = input.creao ?? getAdapters().creao;
  const handle = await creao.startRecovery(packet);
  const tracked: TrackedRecovery = {
    sessionId: input.session.sessionId,
    snapshotVersion: packet.snapshotVersion,
    recoveryRunId: handle.recoveryRunId,
    providerRunId: started.providerRunId,
    ...(handle.externalReference ? { externalReference: handle.externalReference } : {}),
    packet,
    watchSnapshot: true,
    dropped: false,
    pollStreak: 0,
  };
  tracks.set(handle.recoveryRunId, tracked);
  await persist(input.gateway, input.session, tracked, handle);
  scheduleFollow(input.gateway, input.session, creao, tracked);
  const failed = handle.providerStatus === "failed" || handle.providerStatus === "timed_out";
  return {
    recoveryRunId: handle.recoveryRunId,
    providerStatus: failed ? "failed" : "pending",
    requestId: input.httpRequestId,
    provenance: handle.provenance,
    ...(handle.fallbackReason ? { fallbackReason: handle.fallbackReason } : {}),
  };
}

/**
 * Reads a recovery this session started.
 *
 * A stored live `completed` row is returned without calling CREAO. When the
 * in-memory track is missing, the stored row supplies `externalReference`.
 * The same persist, recompute, and finish steps the background loop uses run
 * here and are safe to repeat.
 *
 * @param input.session - Cookie session. Another session's run is refused.
 * @param input.recoveryRunId - Id returned by `beginRecovery`.
 * @param input.requestId - HTTP request id.
 * @param input.gateway - Convex gateway. Required to read a stored proposal.
 * @param input.creao - Adapter that polls CREAO. The in-memory cache is optional.
 * @returns Status, the six proposal fields when they exist, and provenance.
 * @throws GatewayCallError `INVALID_INPUT` when the id is unknown.
 * @throws GatewayCallError `FORBIDDEN` when the run belongs to another session.
 * Side effects: may call `getRecovery` once when no live completion is stored.
 *   May persist, recompute, and finish the provider run.
 */
export async function readRecovery(input: {
  session: GatewaySession;
  recoveryRunId: string;
  requestId: string;
  gateway: ConvexGateway;
  creao?: CreaoAdapter;
}): Promise<RecoveryStatusResponse> {
  const tracked = tracks.get(input.recoveryRunId);
  if (tracked && tracked.sessionId !== input.session.sessionId) {
    throw new GatewayCallError("FORBIDDEN", "Recovery run is not in this session.");
  }
  const stored = await loadStored(input.gateway, input.session, input.recoveryRunId);
  if (tracked?.dropped) return droppedResponse(input.recoveryRunId, input.requestId, stored);
  if (isLiveCompletion(stored)) {
    await ensureCompleted(input.gateway, input.session, stored, tracked ?? null);
    if (tracked?.dropped) return droppedResponse(input.recoveryRunId, input.requestId, stored);
    return responseFromStored(
      stored,
      input.requestId,
      tracked?.packet.approvedCandidateIds ?? [],
    );
  }
  let context: TrackedRecovery;
  if (tracked) {
    context = tracked;
  } else if (stored) {
    context = await contextFromStored(input.gateway, input.session, input.recoveryRunId, stored);
  } else {
    throw new GatewayCallError("INVALID_INPUT", "Recovery run is not in this session.");
  }
  const creao = input.creao ?? getAdapters().creao;
  const hit = await pollRecovery(creao, context);
  await applyHandle(input.gateway, input.session, context, hit);
  const again = await loadStored(input.gateway, input.session, input.recoveryRunId);
  if (context.dropped) {
    return droppedResponse(input.recoveryRunId, input.requestId, again ?? stored);
  }
  if (isLiveCompletion(again)) {
    return responseFromStored(again, input.requestId, context.packet.approvedCandidateIds);
  }
  const handle =
    hit.handle.recoveryRunId === context.recoveryRunId
      ? hit.handle
      : { ...hit.handle, recoveryRunId: context.recoveryRunId };
  return responseFromHandle(handle, input.requestId, context.packet.approvedCandidateIds, false);
}

/**
 * Waits for background polls started in this process.
 *
 * @returns When every in-flight poll has stopped.
 * Side effects: none besides waiting.
 */
export function recoveryWatches(): Promise<void> {
  return Promise.all([...watches]).then(() => undefined);
}

/**
 * Keeps `follow` alive after the response. Outside a request, `after()` throws
 * and the promise is already running, which is what unit tests wait on.
 *
 * @param gateway - Convex gateway.
 * @param session - Cookie session.
 * @param creao - Adapter that polls.
 * @param tracked - Run started in this call.
 * Side effects: starts `follow`. Registers it with `after()` when a request is active.
 */
function scheduleFollow(
  gateway: ConvexGateway,
  session: GatewaySession,
  creao: CreaoAdapter,
  tracked: TrackedRecovery,
): void {
  const job = follow(gateway, session, creao, tracked).finally(() => {
    watches.delete(job);
  });
  watches.add(job);
  try {
    after(job);
  } catch {
    // No request scope. The promise is already running.
  }
}

async function follow(
  gateway: ConvexGateway,
  session: GatewaySession,
  creao: CreaoAdapter,
  tracked: TrackedRecovery,
): Promise<void> {
  const deadline = Date.now() + CREAO_BACKGROUND_BUDGET_MS;
  for (;;) {
    const hit = await pollRecovery(creao, tracked);
    const pending =
      hit.handle.providerStatus === "pending" || hit.handle.providerStatus === "running";
    if (pending && Date.now() >= deadline) {
      await finish(gateway, session, tracked, "timed_out", "BACKGROUND_BUDGET");
      return;
    }
    await applyHandle(gateway, session, tracked, hit);
    if (tracked.dropped || !pending) return;
    const slot = leases.get(tracked.recoveryRunId);
    if (hit.fresh) {
      const delay = creaoPollDelayMs({
        fallbackReason: hit.handle.fallbackReason,
        streak: tracked.pollStreak,
      });
      tracked.pollStreak = delay.streak;
      await sleep(delay.delayMs);
      continue;
    }
    const quiet = slot?.quietMs ?? CREAO_POLL_INTERVAL_MS;
    const elapsed = slot ? Date.now() - slot.at : 0;
    await sleep(Math.max(25, quiet - elapsed));
  }
}

/**
 * One status read per poll interval for this process. A GET and `follow` share it.
 *
 * @param creao - Adapter. The second argument is the stored CREAO run id.
 * @param tracked - Local run. `externalReference` is forwarded when present.
 * @returns The handle, and whether this call contacted the adapter.
 * Side effects: at most one `getRecovery` per {@link CREAO_POLL_INTERVAL_MS}, longer after a 429.
 */
async function pollRecovery(creao: CreaoAdapter, tracked: TrackedRecovery): Promise<PollHit> {
  const key = tracked.recoveryRunId;
  const slot = leases.get(key);
  if (slot?.inflight) return { handle: await slot.inflight, fresh: false };
  if (slot?.handle && Date.now() - slot.at < slot.quietMs) {
    return { handle: slot.handle, fresh: false };
  }
  const inflight = creao.getRecovery(tracked.recoveryRunId, tracked.externalReference);
  leases.set(key, {
    at: slot?.at ?? Date.now(),
    quietMs: slot?.quietMs ?? CREAO_POLL_INTERVAL_MS,
    ...(slot?.handle ? { handle: slot.handle } : {}),
    inflight,
  });
  try {
    const handle = await inflight;
    if (handle.externalReference && !isLocalCreaoId(handle.externalReference)) {
      tracked.externalReference = handle.externalReference;
    }
    const quiet = creaoPollDelayMs({
      fallbackReason: handle.fallbackReason,
      streak: tracked.pollStreak,
    });
    leases.set(key, { at: Date.now(), quietMs: quiet.delayMs, handle });
    return { handle, fresh: true };
  } catch (error) {
    if (slot?.handle) leases.set(key, { at: slot.at, quietMs: slot.quietMs, handle: slot.handle });
    else leases.delete(key);
    throw error;
  }
}

async function applyHandle(
  gateway: ConvexGateway,
  session: GatewaySession,
  tracked: TrackedRecovery,
  hit: PollHit,
): Promise<void> {
  const workspace = await gateway.getWorkspace(session);
  if (tracked.watchSnapshot && workspace.snapshot.snapshotVersion !== tracked.snapshotVersion) {
    tracked.dropped = true;
    await finish(gateway, session, tracked, "failed", "SNAPSHOT_MOVED");
    return;
  }
  await persist(gateway, session, tracked, hit.handle);
  if (hit.handle.providerStatus === "pending" || hit.handle.providerStatus === "running") return;
  if (recoveryIsFinished(hit.handle)) {
    await ensureCompleted(gateway, session, trackedToStored(tracked, hit.handle), tracked);
    return;
  }
  await finish(
    gateway,
    session,
    tracked,
    hit.handle.providerStatus === "timed_out" ? "timed_out" : "failed",
    hit.handle.providerStatus === "timed_out" ? "TIMED_OUT" : "NOT_A_FINISHED_RUN",
  );
}

/**
 * Finishes a live completion and recomputes once per process. A repeat is a no-op.
 *
 * @param gateway - Convex gateway.
 * @param session - Cookie session.
 * @param stored - Live completed fields, or the handle just polled.
 * @param tracked - Cache row when this process has the original snapshot version.
 * Side effects: `finishProviderRun` and `recomputePlan`. Neither calls CREAO.
 */
async function ensureCompleted(
  gateway: ConvexGateway,
  session: GatewaySession,
  stored: Pick<StoredRecoveryResult, "recoveryRunId" | "providerRunId" | "externalReference">,
  tracked: TrackedRecovery | null,
): Promise<void> {
  const key = stored.recoveryRunId;
  const existing = settlements.get(key);
  if (existing) return existing;
  const job = finishCompleted(gateway, session, stored, tracked).catch((error: unknown) => {
    settlements.delete(key);
    throw error;
  });
  settlements.set(key, job);
  await job;
}

async function finishCompleted(
  gateway: ConvexGateway,
  session: GatewaySession,
  stored: Pick<StoredRecoveryResult, "recoveryRunId" | "providerRunId" | "externalReference">,
  tracked: TrackedRecovery | null,
): Promise<void> {
  const workspace = await gateway.getWorkspace(session);
  const anchor = tracked ?? {
    sessionId: session.sessionId,
    snapshotVersion: workspace.snapshot.snapshotVersion,
    recoveryRunId: stored.recoveryRunId,
    providerRunId: stored.providerRunId,
    ...(stored.externalReference ? { externalReference: stored.externalReference } : {}),
    packet: emptyPacket(workspace.snapshot.snapshotVersion),
    watchSnapshot: false,
    dropped: false,
    pollStreak: 0,
  };
  if (anchor.watchSnapshot && workspace.snapshot.snapshotVersion !== anchor.snapshotVersion) {
    anchor.dropped = true;
    if (tracked) tracked.dropped = true;
    await finish(gateway, session, anchor, "failed", "SNAPSHOT_MOVED");
    return;
  }
  const version = anchor.watchSnapshot
    ? anchor.snapshotVersion
    : workspace.snapshot.snapshotVersion;
  await recompute(gateway, session, version);
  const external = stored.externalReference ?? anchor.externalReference ?? anchor.recoveryRunId;
  await finish(gateway, session, anchor, "completed", undefined, external);
}

async function contextFromStored(
  gateway: ConvexGateway,
  session: GatewaySession,
  recoveryRunId: string,
  stored: StoredRecoveryResult,
): Promise<TrackedRecovery> {
  const workspace = await gateway.getWorkspace(session);
  const work = workspace.snapshot.workItems[0];
  let packet = emptyPacket(workspace.snapshot.snapshotVersion, work?.id);
  if (work) {
    try {
      packet = buildRecoveryPacket(workspace, work.id);
    } catch {
      packet = emptyPacket(workspace.snapshot.snapshotVersion, work.id);
    }
  }
  const tracked: TrackedRecovery = {
    sessionId: session.sessionId,
    snapshotVersion: workspace.snapshot.snapshotVersion,
    recoveryRunId,
    providerRunId: stored.providerRunId,
    ...(stored.externalReference ? { externalReference: stored.externalReference } : {}),
    packet,
    watchSnapshot: false,
    dropped: false,
    pollStreak: 0,
  };
  tracks.set(recoveryRunId, tracked);
  return tracked;
}

function trackedToStored(
  tracked: TrackedRecovery,
  handle: CreaoRunHandle,
): Pick<StoredRecoveryResult, "recoveryRunId" | "providerRunId" | "externalReference"> {
  const external = handle.externalReference ?? tracked.externalReference;
  return {
    recoveryRunId: tracked.recoveryRunId,
    providerRunId: tracked.providerRunId,
    ...(external ? { externalReference: external } : {}),
  };
}

async function recompute(
  gateway: ConvexGateway,
  session: GatewaySession,
  snapshotVersion: number,
): Promise<void> {
  const workspace = await gateway.getWorkspace(session);
  if (workspace.snapshot.snapshotVersion !== snapshotVersion) return;
  const obligationIds = workspace.snapshot.obligations
    .filter((row) => row.status !== "paid")
    .map((row) => row.id);
  if (obligationIds.length === 0) return;
  await recomputePlan(
    gateway,
    session,
    { obligationIds, horizonDays: 60, expectedSnapshotVersion: snapshotVersion },
    null,
  );
}

async function finish(
  gateway: ConvexGateway,
  session: GatewaySession,
  tracked: TrackedRecovery,
  status: "completed" | "failed" | "timed_out",
  errorCode: string | undefined,
  externalReference?: string,
): Promise<void> {
  const result = await gateway.finishProviderRun(session, {
    providerRunId: tracked.providerRunId,
    status,
    ...(externalReference ? { externalReference } : {}),
    ...(errorCode ? { errorCode } : {}),
  });
  if (!result.ok && result.code !== "INVALID_INPUT") {
    throw new GatewayCallError(result.code, result.message);
  }
}

async function persist(
  gateway: ConvexGateway,
  session: GatewaySession,
  tracked: TrackedRecovery,
  handle: CreaoRunHandle,
): Promise<void> {
  const shown = presentedCandidate(handle, tracked.packet.approvedCandidateIds);
  const status = terminalStatus(handle);
  const externalReference = handle.externalReference ?? tracked.externalReference;
  const saved = await gateway.saveRecoveryResult(session, {
    recoveryRunId: tracked.recoveryRunId,
    providerRunId: tracked.providerRunId,
    status,
    provenance: handle.provenance,
    evidenceRefs: handle.evidenceRefs,
    ...(externalReference ? { externalReference } : {}),
    ...(handle.analysis ? { analysis: handle.analysis } : {}),
    ...(handle.failureCause ? { failureCause: handle.failureCause } : {}),
    ...(handle.comparison ? { comparison: handle.comparison } : {}),
    ...(handle.proposal ? { proposal: handle.proposal } : {}),
    ...(handle.evidence ? { evidence: handle.evidence } : {}),
    ...(handle.nextQuestion ? { nextQuestion: handle.nextQuestion } : {}),
    ...recommendationWrite(shown),
    ...(shown.warnings.length > 0 ? { warnings: shown.warnings } : {}),
    ...(handle.fallbackReason ? { fallbackReason: handle.fallbackReason } : {}),
  });
  if (!saved.ok && saved.code !== "INVALID_INPUT") {
    throw new GatewayCallError(saved.code, saved.message);
  }
}

async function loadStored(
  gateway: ConvexGateway,
  session: GatewaySession,
  recoveryRunId: string,
): Promise<StoredRecoveryResult | null> {
  const loaded = await gateway.readRecoveryResult(session, recoveryRunId);
  if (!loaded.ok) return null;
  return loaded.result;
}

function isLiveCompletion(stored: StoredRecoveryResult | null): stored is StoredRecoveryResult {
  return stored !== null && stored.provenance === "live" && stored.status === "completed";
}

function responseFromStored(
  stored: StoredRecoveryResult,
  requestId: string,
  approvedCandidateIds: readonly string[],
): RecoveryStatusResponse {
  const shown = presentedStored(stored, approvedCandidateIds);
  return {
    recoveryRunId: stored.recoveryRunId,
    status: stored.status,
    ...(stored.analysis ? { analysis: stored.analysis } : {}),
    ...(stored.failureCause ? { failureCause: stored.failureCause } : {}),
    ...(stored.comparison ? { comparison: stored.comparison } : {}),
    ...(stored.proposal ? { proposal: stored.proposal } : {}),
    ...(stored.evidence ? { evidence: stored.evidence } : {}),
    ...(stored.nextQuestion ? { nextQuestion: stored.nextQuestion } : {}),
    ...recommendationWrite(shown),
    ...(stored.warnings ? { warnings: stored.warnings } : {}),
    evidenceRefs: stored.evidenceRefs,
    requestId,
    provenance: stored.provenance,
    ...(stored.fallbackReason ? { fallbackReason: stored.fallbackReason } : {}),
  };
}

function responseFromHandle(
  handle: CreaoRunHandle,
  requestId: string,
  approvedCandidateIds: readonly string[],
  dropped: boolean,
): RecoveryStatusResponse {
  const shown = presentedCandidate(handle, approvedCandidateIds);
  const finished = recoveryIsFinished(handle) && !dropped;
  return {
    recoveryRunId: handle.recoveryRunId,
    status: dropped ? "failed" : finished ? handle.providerStatus : nonFinished(handle),
    ...(handle.analysis ? { analysis: handle.analysis } : {}),
    ...(handle.failureCause ? { failureCause: handle.failureCause } : {}),
    ...(handle.comparison ? { comparison: handle.comparison } : {}),
    ...(handle.proposal ? { proposal: handle.proposal } : {}),
    ...(handle.evidence ? { evidence: handle.evidence } : {}),
    ...(handle.nextQuestion ? { nextQuestion: handle.nextQuestion } : {}),
    ...recommendationWrite(shown),
    ...(shown.warnings.length > 0 ? { warnings: shown.warnings } : {}),
    evidenceRefs: handle.evidenceRefs,
    requestId,
    provenance: handle.provenance,
    ...(dropped
      ? { fallbackReason: "Snapshot version moved. The recovery result was dropped." }
      : handle.fallbackReason
        ? { fallbackReason: handle.fallbackReason }
        : {}),
  };
}

function droppedResponse(
  recoveryRunId: string,
  requestId: string,
  stored: StoredRecoveryResult | null,
): RecoveryStatusResponse {
  return {
    recoveryRunId,
    status: "failed",
    ...(stored?.analysis ? { analysis: stored.analysis } : {}),
    evidenceRefs: stored?.evidenceRefs ?? [],
    requestId,
    provenance: stored?.provenance ?? "fixture",
    fallbackReason: "Snapshot version moved. The recovery result was dropped.",
  };
}

/** CREAO's id, the labeled recommendation, and warnings for one recovery read. */
interface ShownCandidate {
  proposedCandidateId?: string;
  recommendedCandidateId?: string;
  recommendationSource?: "engine" | "creao";
  warnings: string[];
}

/**
 * Keeps CREAO's id when it is approved, and labels an engine default when it is not.
 *
 * @param handle - Adapter handle. The engine id on the handle is used only when this
 *   process no longer has the approved list.
 * @param approvedCandidateIds - Ranked ids from the incident, winner first.
 * @returns The CREAO id, the labeled recommendation, and warnings. An engine id is
 *   not returned as `proposedCandidateId`.
 * Side effects: none.
 */
function presentedCandidate(
  handle: CreaoRunHandle,
  approvedCandidateIds: readonly string[],
): ShownCandidate {
  const checked = checkedCandidate(handle, approvedCandidateIds);
  const hasProposal = Boolean(handle.failureCause || handle.proposal || handle.comparison);
  const labeled =
    hasProposal || checked.proposedCandidateId
      ? labelCandidateRecommendation(checked.proposedCandidateId, approvedCandidateIds)
      : {};
  if (labeled.recommendationSource && labeled.recommendedCandidateId) {
    return {
      warnings: checked.warnings,
      ...creaoOrEngine(
        labeled.recommendationSource,
        labeled.recommendedCandidateId,
        checked.proposedCandidateId,
      ),
    };
  }
  if (
    handle.recommendationSource === "engine" &&
    handle.recommendedCandidateId &&
    checked.proposedCandidateId === undefined
  ) {
    return {
      warnings: checked.warnings,
      recommendedCandidateId: handle.recommendedCandidateId,
      recommendationSource: "engine",
    };
  }
  if (
    handle.recommendationSource === "creao" &&
    handle.recommendedCandidateId &&
    handle.recommendedCandidateId === checked.proposedCandidateId
  ) {
    return {
      warnings: checked.warnings,
      proposedCandidateId: checked.proposedCandidateId,
      recommendedCandidateId: handle.recommendedCandidateId,
      recommendationSource: "creao",
    };
  }
  return {
    warnings: checked.warnings,
    ...(checked.proposedCandidateId ? { proposedCandidateId: checked.proposedCandidateId } : {}),
  };
}

/**
 * @param stored - Parsed row. A stored engine pick is kept.
 * @param approvedCandidateIds - Ranked ids when this process still has the packet.
 * @returns The labeled id. An engine source does not include `proposedCandidateId`.
 * Side effects: none.
 */
function presentedStored(
  stored: StoredRecoveryResult,
  approvedCandidateIds: readonly string[],
): ShownCandidate {
  if (stored.recommendedCandidateId && stored.recommendationSource) {
    return {
      warnings: [],
      ...creaoOrEngine(
        stored.recommendationSource,
        stored.recommendedCandidateId,
        stored.proposedCandidateId,
      ),
    };
  }
  const hasProposal = Boolean(stored.failureCause || stored.proposal || stored.comparison);
  const labeled =
    hasProposal || stored.proposedCandidateId
      ? labelCandidateRecommendation(stored.proposedCandidateId, approvedCandidateIds)
      : {};
  if (labeled.recommendationSource && labeled.recommendedCandidateId) {
    return {
      warnings: [],
      ...creaoOrEngine(
        labeled.recommendationSource,
        labeled.recommendedCandidateId,
        stored.proposedCandidateId,
      ),
    };
  }
  return {
    warnings: [],
    ...(stored.proposedCandidateId ? { proposedCandidateId: stored.proposedCandidateId } : {}),
  };
}

/**
 * @param source - Who chose the id.
 * @param recommendedCandidateId - Id to show.
 * @param proposedCandidateId - CREAO's id, when it survived the approved-list check.
 * @returns The pair. `engine` omits `proposedCandidateId`.
 * Side effects: none.
 */
function creaoOrEngine(
  source: "engine" | "creao",
  recommendedCandidateId: string,
  proposedCandidateId: string | undefined,
): Pick<ShownCandidate, "proposedCandidateId" | "recommendedCandidateId" | "recommendationSource"> {
  if (source === "creao" && proposedCandidateId === recommendedCandidateId) {
    return {
      proposedCandidateId,
      recommendedCandidateId,
      recommendationSource: "creao",
    };
  }
  return { recommendedCandidateId, recommendationSource: "engine" };
}

/**
 * @param shown - Labeled candidate. Warnings are not included.
 * @returns Fields for the response or the stored row. An engine pick has no `proposedCandidateId`.
 * Side effects: none.
 */
function recommendationWrite(
  shown: ShownCandidate,
): Pick<ShownCandidate, "proposedCandidateId" | "recommendedCandidateId" | "recommendationSource"> {
  return {
    ...(shown.proposedCandidateId ? { proposedCandidateId: shown.proposedCandidateId } : {}),
    ...(shown.recommendedCandidateId && shown.recommendationSource
      ? {
          recommendedCandidateId: shown.recommendedCandidateId,
          recommendationSource: shown.recommendationSource,
        }
      : {}),
  };
}

/**
 * Drops a candidate id that was not approved.
 *
 * @param handle - Adapter handle. The id is optional.
 * @param approvedCandidateIds - Ids sent on the incident packet.
 * @returns The id when it is approved, and a warning when it was cleared.
 * Side effects: none.
 */
function checkedCandidate(
  handle: CreaoRunHandle,
  approvedCandidateIds: readonly string[],
): { proposedCandidateId?: string; warnings: string[] } {
  const warnings = [...(handle.warnings ?? [])];
  const id = handle.proposedCandidateId;
  if (!id) return { warnings };
  if (approvedCandidateIds.includes(id)) return { proposedCandidateId: id, warnings };
  const warning = `proposedCandidateId ${id.slice(0, 80)} is not an approved candidate.`;
  if (!warnings.includes(warning)) warnings.push(warning);
  return { warnings: warnings.slice(0, 8) };
}

function terminalStatus(handle: CreaoRunHandle): StoredRecoveryResult["status"] {
  if (handle.providerStatus === "completed" && handle.provenance !== "live") return "failed";
  if (handle.providerStatus === "pending") return "pending";
  if (handle.providerStatus === "running") return "running";
  if (handle.providerStatus === "timed_out") return "timed_out";
  if (handle.providerStatus === "completed") return "completed";
  return "failed";
}

function nonFinished(handle: CreaoRunHandle): RecoveryStatusResponse["status"] {
  if (handle.providerStatus === "completed") return "failed";
  return handle.providerStatus;
}

function emptyPacket(snapshotVersion: number, workItemId = "work-recovery"): CreaoIncidentPacket {
  return {
    workItemId,
    snapshotVersion,
    beforePlanSummary: "Previous plan.",
    afterPlanSummary: "Current plan.",
    infeasibilityReasons: [],
    approvedCandidateIds: [],
    allowedActions: ["approve", "reject", "cancel"],
  };
}

function isLocalCreaoId(id: string): boolean {
  return id.startsWith("creao-") || id.startsWith("fxcreao-");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
