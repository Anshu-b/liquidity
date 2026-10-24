/**
 * @module
 * Server-side Convex gateway. Implementations live in `app/api`.
 *
 * The browser does not import this module. Route handlers depend on the
 * interface so tests can pass an in-memory `convex-test` backend and the
 * process can pass `ConvexHttpClient` when a deployment has the functions.
 */
import type {
  AuditEvent,
  CreatePlanResponse,
  DemoPersonaId,
  FundingPlan,
  ProviderName,
  ScenarioEventName,
  WorkState,
} from "@/lib/contracts";

/** Credentials Convex checks by hashing the token. Never log `sessionToken`. */
export interface GatewaySession {
  sessionId: string;
  sessionToken: string;
}

/** A mutation refused the write and committed an audit row when it could. */
export interface GatewayDenial {
  ok: false;
  code: "UNAUTHENTICATED" | "FORBIDDEN" | "STALE_VERSION" | "INVALID_INPUT" | "RATE_LIMITED";
  message: string;
  auditEventId?: string;
}

/** Workspace read plus the fields the HTTP schema leaves off. */
export interface GatewayWorkspace {
  /** Contract snapshot without `requestId`. The route adds that. */
  snapshot: Omit<import("@/lib/contracts").WorkspaceSnapshot, "requestId">;
  scenarioEvents: {
    id: string;
    event: ScenarioEventName;
    snapshotVersion: number;
    insertedAt: string;
  }[];
  auditChainIntact: boolean;
}

/** Where the gateway is actually talking. */
export type GatewayMode = "convex-http" | "memory";

/**
 * The Convex operations the Next handlers use.
 * Money fields that come back are integer cents. `snapshotVersion` is a counter.
 */
export interface ConvexGateway {
  /** `convex-http` uses `ConvexHttpClient`. `memory` runs the same modules in-process. */
  readonly mode: GatewayMode;
  /** Public deployment URL when `mode` is `convex-http`. The browser may subscribe to it. */
  readonly convexUrl: string | null;

  /**
   * Mints a session. The token is returned once.
   *
   * @param personaId - Seed to clone. Not a client-supplied authorization scope.
   * @returns The token and counter 1, or a denial.
   */
  createSession(personaId: DemoPersonaId): Promise<
    | {
        ok: true;
        sessionId: string;
        sessionToken: string;
        personaId: DemoPersonaId;
        snapshotVersion: number;
        expiresAt: string;
      }
    | GatewayDenial
  >;

  /**
   * Confirms the token hash.
   *
   * @param session - Cookie material.
   * @returns The public session fields. Does not return the hash.
   * @throws GatewayDenial-shaped error via `GatewayCallError` when the token is wrong.
   */
  readSession(session: GatewaySession): Promise<{
    sessionId: string;
    personaId: DemoPersonaId;
    expiresAt: string;
    snapshotVersion: number;
    createdAt: string;
  }>;

  /** Resets the seed and bumps the counter. Plans are invalidated, not deleted. */
  resetSession(
    session: GatewaySession,
    expectedSnapshotVersion: number,
  ): Promise<
    | {
        ok: true;
        sessionId: string;
        personaId: DemoPersonaId;
        snapshotVersion: number;
        invalidatedPlanIds: string[];
        auditEventId: string;
      }
    | GatewayDenial
  >;

  /** Full workspace, including scenario events the HTTP body does not repeat. */
  getWorkspace(session: GatewaySession): Promise<GatewayWorkspace>;

  /** Records an event, invalidates plans, and bumps the counter. Does not reprice. */
  injectScenario(
    session: GatewaySession,
    expectedSnapshotVersion: number,
    event: ScenarioEventName,
  ): Promise<
    | {
        ok: true;
        snapshotVersion: number;
        insertedEventId: string;
        invalidatedPlanIds: string[];
        auditEventId: string;
      }
    | GatewayDenial
  >;

  /**
   * Stores the selected plan and the other candidates.
   * `forecast` on the selected plan is the daily projector output, in cents.
   */
  storePlan(
    session: GatewaySession,
    expectedSnapshotVersion: number,
    plan: FundingPlan,
    forecast: CreatePlanResponse["forecast"],
    candidates: FundingPlan[],
  ): Promise<
    { ok: true; planId: string; snapshotVersion: number; auditEventId: string } | GatewayDenial
  >;

  /** Inserts a `NEW` work item at the current counter. */
  createWorkItem(
    session: GatewaySession,
    expectedSnapshotVersion: number,
    title: string,
    obligationIds: string[],
    planId: string,
  ): Promise<
    | { ok: true; workItemId: string; state: "NEW"; snapshotVersion: number; auditEventId: string }
    | GatewayDenial
  >;

  /** Moves a work item. Browser `execute` is rejected inside Convex as well as in the route. */
  transitionWorkItem(
    session: GatewaySession,
    input: {
      expectedSnapshotVersion: number;
      workItemId: string;
      command: "propose" | "approve" | "reject" | "cancel" | "execute";
      actor: "user" | "system" | "gateway";
      origin: "browser" | "gateway";
      idempotencyKey: string;
      planId?: string;
      reason?: string;
    },
  ): Promise<
    | {
        ok: true;
        workItemId: string;
        state: WorkState;
        auditEventId: string;
        idempotentReplay: boolean;
        snapshotVersion: number;
      }
    | GatewayDenial
  >;

  /** Appends a `note_` audit row. The actor is forced to `user` by Convex. */
  appendNote(
    session: GatewaySession,
    input: {
      eventType: string;
      reasonCode: string;
      evidenceRefs: string[];
      workItemId?: string;
    },
  ): Promise<{ ok: true; auditEventId: string } | GatewayDenial>;

  /** Audit chain, oldest first. */
  listAudit(session: GatewaySession): Promise<{ events: AuditEvent[]; chainIntact: boolean }>;

  /**
   * Inserts a pending provider-run row. The body of the sponsor call is not stored.
   *
   * @param session - Cookie session.
   * @param input.provider - Adapter name.
   * @param input.operation - Short name such as `explain`. Not a URL.
   * @param input.requestId - Our id for the attempt. Not a key.
   */
  startProviderRun(
    session: GatewaySession,
    input: { provider: ProviderName; operation: string; requestId: string },
  ): Promise<
    { ok: true; providerRunId: string; status: "pending"; auditEventId: string } | GatewayDenial
  >;

  /**
   * Finishes a pending run. `completed` is only for a live sponsor result.
   *
   * @param session - Cookie session.
   * @param input.status - Terminal status. `pending` is refused.
   * @param input.externalReference - Sponsor id, when one exists. Not a raw body.
   * @param input.errorCode - Required for `failed` and `timed_out`.
   */
  finishProviderRun(
    session: GatewaySession,
    input: {
      providerRunId: string;
      status: "completed" | "failed" | "timed_out";
      externalReference?: string;
      errorCode?: string;
    },
  ): Promise<
    { ok: true; providerRunId: string; status: string; idempotentReplay: boolean } | GatewayDenial
  >;
}

/** A Convex query failed. `code` matches the API envelope when Convex sent one. */
export class GatewayCallError extends Error {
  readonly code: GatewayDenial["code"] | "PROVIDER_UNAVAILABLE";

  /**
   * @param code - Error code.
   * @param message - Safe message. Must not contain the token.
   */
  constructor(code: GatewayCallError["code"], message: string) {
    super(message);
    this.name = "GatewayCallError";
    this.code = code;
  }
}
