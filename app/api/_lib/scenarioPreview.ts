/**
 * @module
 * Read-only scenario preview for one demo session.
 *
 * Loads the workspace, applies already recorded scenario events, then calls
 * `evaluateScenarioImpact`. It does not store a plan or inject an event.
 */
import type { ConvexGateway, GatewaySession, GatewayWorkspace } from "@/lib/api/gateway";
import type { IsoDate, ProposedChange, ScenarioPreviewResponse } from "@/lib/contracts";
import { proposedChangeSchema, scenarioPreviewResponseSchema } from "@/lib/contracts";
import { addCalendarDays, evaluateScenarioImpact, FinanceError } from "@/lib/finance";
import type { ScenarioSnapshot } from "@/lib/finance";
import { assetPoliciesEnabled } from "@/lib/policies/feature";
import { applyScenarioEvents } from "@/app/api/_lib/applyEvents";
import { RouteFailure } from "@/app/api/_lib/http";
import { z } from "zod";

const WINDOW_MS = 10_000;
const MAX_PREVIEWS = 30;
const stampsBySession = new Map<string, number[]>();

const wireSchema = z
  .object({
    expectedSnapshotVersion: z.number().int().nonnegative(),
    clientNonce: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    previewHorizonDays: z
      .union([z.literal(7), z.literal(30), z.literal(60), z.literal(180)])
      .optional(),
    engineHorizonDays: z.union([z.literal(60), z.literal(180)]).optional(),
    clampProfile: z.enum(["alex_lab", "jordan_lab", "none"]).optional(),
    changes: z.array(z.unknown()).max(8),
  })
  .strict();

/**
 * Decides whether another preview is inside the session window.
 *
 * @param previous - Prior acceptance timestamps in milliseconds.
 * @param now - Current timestamp in milliseconds.
 * @returns Whether this call is allowed, and the stamps to keep.
 * Side effects: none.
 */
export function takePreviewSlot(
  previous: readonly number[],
  now: number,
): { allowed: boolean; stamps: number[] } {
  const stamps = previous.filter((stamp) => now - stamp < WINDOW_MS);
  if (stamps.length >= MAX_PREVIEWS) return { allowed: false, stamps };
  return { allowed: true, stamps: [...stamps, now] };
}

/**
 * Pulls Alex and Jordan lab sliders into their published ranges.
 *
 * @param changes - Parsed changes. Amounts are cents.
 * @param profile - `alex_lab` uses the $500–$3,000 floor and $0–$6,000 expense caps.
 * @returns The changes to evaluate and every clamp that changed a number.
 * Side effects: none.
 */
export function clampLabChanges(
  changes: readonly ProposedChange[],
  profile: "alex_lab" | "jordan_lab" | "none",
): {
  changes: ProposedChange[];
  clamps: { field: string; requested: number | string; applied: number | string }[];
} {
  if (profile === "none" || profile === "jordan_lab") {
    return { changes: changes.map((change) => ({ ...change })), clamps: [] };
  }
  const clamps: { field: string; requested: number | string; applied: number | string }[] = [];
  const next = changes.map((change, index) => {
    if (change.type === "checking_floor") {
      const applied = clamp(change.checkingFloorCents, 50_000, 300_000);
      if (applied !== change.checkingFloorCents) {
        clamps.push({
          field: `changes[${index}].checkingFloorCents`,
          requested: change.checkingFloorCents,
          applied,
        });
      }
      return { ...change, checkingFloorCents: applied };
    }
    if (change.type === "expense") {
      const requested = change.amountCents;
      const applied = clamp(requested, 0, 600_000);
      if (applied !== requested) {
        clamps.push({ field: `changes[${index}].amountCents`, requested, applied });
      }
      return { ...change, amountCents: applied };
    }
    if (change.type === "purchase") {
      const requested = change.purchase.amountCents;
      const applied = clamp(requested, 1, 600_000);
      if (applied !== requested) {
        clamps.push({ field: `changes[${index}].purchase.amountCents`, requested, applied });
      }
      return { ...change, purchase: { ...change.purchase, amountCents: applied } };
    }
    return { ...change };
  });
  return { changes: next, clamps };
}

/**
 * Runs one preview for a session.
 *
 * @param gateway - Memory or Convex gateway. Only `getWorkspace` is called.
 * @param session - Cookie session. The persona comes from this, not the body.
 * @param payload - Untrusted JSON.
 * @param requestId - HTTP request id. Not an input to the scenario hash.
 * @returns The contract body. `snapshotVersion` is the current counter.
 * @throws RouteFailure `INVALID_INPUT`, `STALE_VERSION`, or `RATE_LIMITED`.
 * Side effects: none on the workspace. Updates an in-memory rate-limit window.
 */
export async function previewSession(
  gateway: ConvexGateway,
  session: GatewaySession,
  payload: unknown,
  requestId: string,
): Promise<ScenarioPreviewResponse> {
  const slot = takePreviewSlot(stampsBySession.get(session.sessionId) ?? [], Date.now());
  stampsBySession.set(session.sessionId, slot.stamps);
  if (!slot.allowed) {
    throw new RouteFailure(
      "RATE_LIMITED",
      "Too many scenario previews. Wait a moment and try again.",
    );
  }
  const wire = wireSchema.safeParse(payload);
  if (!wire.success) {
    throw new RouteFailure("INVALID_INPUT", "The request body does not match the contract.");
  }
  const changes: ProposedChange[] = [];
  for (const change of wire.data.changes) {
    const parsed = proposedChangeSchema.safeParse(change);
    if (!parsed.success) {
      throw new RouteFailure("INVALID_INPUT", "A scenario change is outside the allowed range.");
    }
    changes.push(parsed.data);
  }
  const workspace = await gateway.getWorkspace(session);
  if (workspace.snapshot.snapshotVersion !== wire.data.expectedSnapshotVersion) {
    throw new RouteFailure("STALE_VERSION", "Snapshot version is stale.");
  }
  const previewHorizonDays = wire.data.previewHorizonDays ?? 30;
  const engineHorizonDays = wire.data.engineHorizonDays ?? 60;
  if (previewHorizonDays > engineHorizonDays) {
    throw new RouteFailure("INVALID_INPUT", "Preview horizon is longer than the engine horizon.");
  }
  const profile = wire.data.clampProfile ?? "none";
  const clamped = clampLabChanges(changes, profile);
  assertDates(clamped.changes, workspace.snapshot.persona.asOfDate, previewHorizonDays);
  const snapshot = snapshotFromWorkspace(workspace, engineHorizonDays, previewHorizonDays);
  try {
    const impact = evaluateScenarioImpact(
      snapshot,
      clamped.changes,
      workspace.snapshot.policies,
      workspace.snapshot.persona.asOfDate,
    );
    return scenarioPreviewResponseSchema.parse({
      ...impact,
      requestId,
      clientNonce: wire.data.clientNonce,
      clamps: clamped.clamps,
    });
  } catch (error) {
    if (error instanceof FinanceError && error.code === "invalid_scenario") {
      throw new RouteFailure("INVALID_INPUT", error.message);
    }
    throw error;
  }
}

/**
 * Builds the evaluator snapshot from a session workspace.
 *
 * Recorded scenario events are already applied. Draft lab changes are not.
 * A future purchase-impact route can call this and then `evaluateScenarioImpact`.
 *
 * @param workspace - Session read. Balances are cents.
 * @param engineHorizonDays - `60` or `180`.
 * @param previewHorizonDays - Chart length. Not stored.
 * @returns A snapshot the pure evaluator accepts.
 * Side effects: none.
 */
export function snapshotFromWorkspace(
  workspace: GatewayWorkspace,
  engineHorizonDays: 60 | 180,
  previewHorizonDays: 7 | 30 | 60 | 180,
): ScenarioSnapshot {
  const snapshot = workspace.snapshot;
  const applied = applyScenarioEvents({
    asOfDate: snapshot.persona.asOfDate,
    inflows: snapshot.inflows,
    obligations: snapshot.obligations,
    events: workspace.scenarioEvents,
    stressHeader: null,
  });
  return {
    snapshotVersion: snapshot.snapshotVersion,
    asOfDate: snapshot.persona.asOfDate,
    horizonDays: engineHorizonDays,
    previewHorizonDays,
    accounts: snapshot.accounts,
    obligations: applied.obligations,
    inflows: applied.inflows,
    transactions: snapshot.transactions,
    holdings: snapshot.holdings,
    assetPolicies: assetPoliciesEnabled() ? (snapshot.assetPolicies ?? []) : [],
    properties: snapshot.properties,
    hypotheticalFacilities: snapshot.hypotheticalFacilities,
    stressMarketDrop: applied.stressMarketDrop,
  };
}

function assertDates(changes: readonly ProposedChange[], asOf: IsoDate, previewDays: number): void {
  const end = addCalendarDays(asOf, previewDays);
  for (const change of changes) {
    const date =
      change.type === "expense"
        ? change.dueOn
        : change.type === "purchase"
          ? change.purchase.intendedPurchaseOn
          : null;
    if (date && (date < asOf || date > end)) {
      throw new RouteFailure("INVALID_INPUT", `Date ${date} is outside the preview horizon.`);
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
