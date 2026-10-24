/**
 * @module
 * CREAO recovery. `startRecovery` returns immediately. Polling stays in the
 * background and stops at `CREAO_BACKGROUND_BUDGET_MS`.
 */
import {
  CREAO_BACKGROUND_BUDGET_MS,
  CREAO_POLL_CAP_MS,
  type CreaoAdapter,
  type CreaoRunHandle,
  type RecoveryStatusResponse,
  type StartRecoveryResponse,
} from "@/lib/contracts";
import { buildIncidentPacket } from "@/lib/agents";
import type { ConvexGateway, GatewaySession } from "@/lib/api/gateway";
import { GatewayCallError } from "@/lib/api/gateway";
import { getAdapters } from "@/app/api/_lib/adapters";
import { recomputePlan } from "@/app/api/_lib/planning";

interface TrackedRecovery {
  sessionId: string;
  snapshotVersion: number;
  recoveryRunId: string;
  providerRunId: string;
  dropped: boolean;
}

const tracks = new Map<string, TrackedRecovery>();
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
 * Side effects: `startRecovery`, a pending provider run, and a background poll.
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
  const plan = workspace.snapshot.currentPlan;
  const packet = buildIncidentPacket({
    workItemId: input.workItemId,
    snapshotVersion: workspace.snapshot.snapshotVersion,
    beforePlanSummary: plan
      ? `Plan ${plan.id} version ${plan.version} is ${plan.status}.`
      : "No plan is stored.",
    afterPlanSummary:
      plan?.explanationFacts.find((fact) => fact.startsWith("Net savings")) ??
      "No savings sentence is stored.",
    infeasibilityReasons: plan?.status === "infeasible" ? plan.riskFlags.slice(0, 8) : [],
    approvedCandidateIds: [],
    allowedActions: ["approve", "reject", "cancel"],
  });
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
    dropped: false,
  };
  tracks.set(handle.recoveryRunId, tracked);
  const job = follow(input.gateway, input.session, creao, tracked).finally(() =>
    watches.delete(job),
  );
  watches.add(job);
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
 * @param input.sessionId - Cookie session id. Another session's run is refused.
 * @param input.recoveryRunId - Id returned by `beginRecovery`.
 * @param input.requestId - HTTP request id.
 * @param input.creao - Adapter that holds the run.
 * @returns Status, analysis text, and provenance. A dropped or fixture result is not `completed`.
 * @throws GatewayCallError `INVALID_INPUT` when the id is unknown.
 * @throws GatewayCallError `FORBIDDEN` when the run belongs to another session.
 * Side effects: one `getRecovery` read. Does not recompute.
 */
export async function readRecovery(input: {
  sessionId: string;
  recoveryRunId: string;
  requestId: string;
  creao?: CreaoAdapter;
}): Promise<RecoveryStatusResponse> {
  const tracked = tracks.get(input.recoveryRunId);
  if (!tracked) throw new GatewayCallError("INVALID_INPUT", "Recovery run is not in this session.");
  if (tracked.sessionId !== input.sessionId) {
    throw new GatewayCallError("FORBIDDEN", "Recovery run is not in this session.");
  }
  const handle = await (input.creao ?? getAdapters().creao).getRecovery(input.recoveryRunId);
  const finished = recoveryIsFinished(handle) && !tracked.dropped;
  return {
    recoveryRunId: handle.recoveryRunId,
    status: tracked.dropped ? "failed" : finished ? handle.providerStatus : nonFinished(handle),
    ...(handle.analysis ? { analysis: handle.analysis } : {}),
    evidenceRefs: handle.evidenceRefs,
    requestId: input.requestId,
    provenance: handle.provenance,
    ...(tracked.dropped
      ? { fallbackReason: "Snapshot version moved. The recovery result was dropped." }
      : handle.fallbackReason
        ? { fallbackReason: handle.fallbackReason }
        : {}),
  };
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

async function follow(
  gateway: ConvexGateway,
  session: GatewaySession,
  creao: CreaoAdapter,
  tracked: TrackedRecovery,
): Promise<void> {
  const deadline = Date.now() + CREAO_BACKGROUND_BUDGET_MS;
  for (;;) {
    const workspace = await gateway.getWorkspace(session);
    if (workspace.snapshot.snapshotVersion !== tracked.snapshotVersion) {
      tracked.dropped = true;
      await finish(gateway, session, tracked, "failed", "SNAPSHOT_MOVED");
      return;
    }
    const handle = await creao.getRecovery(tracked.recoveryRunId);
    if (handle.providerStatus === "pending" || handle.providerStatus === "running") {
      if (Date.now() >= deadline) {
        await finish(gateway, session, tracked, "timed_out", "BACKGROUND_BUDGET");
        return;
      }
      await sleep(CREAO_POLL_CAP_MS);
      continue;
    }
    if (recoveryIsFinished(handle)) {
      await recompute(gateway, session, workspace.snapshot.snapshotVersion);
      await finish(
        gateway,
        session,
        tracked,
        "completed",
        undefined,
        handle.externalReference ?? handle.recoveryRunId,
      );
      return;
    }
    await finish(
      gateway,
      session,
      tracked,
      handle.providerStatus === "timed_out" ? "timed_out" : "failed",
      handle.providerStatus === "timed_out" ? "TIMED_OUT" : "NOT_A_FINISHED_RUN",
    );
    return;
  }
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

function nonFinished(handle: CreaoRunHandle): RecoveryStatusResponse["status"] {
  if (handle.providerStatus === "completed") return "failed";
  return handle.providerStatus;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
