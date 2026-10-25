/**
 * @module
 * Server-side Convex gateway. Implementations live in `app/api`.
 *
 * The browser does not import this module. Route handlers depend on the
 * interface so tests can pass an in-memory `convex-test` backend and the
 * process can pass `ConvexHttpClient` when a deployment has the functions.
 */
import type {
  AssetPolicy,
  AssetPolicyDraft,
  AssetPolicyProposal,
  AuditEvent,
  CreatePlanResponse,
  DemoPersonaId,
  FundingAction,
  FundingPlan,
  ProviderName,
  ScenarioEventName,
  ActivitySources,
  StoredRecoveryResult,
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
  code:
    | "UNAUTHENTICATED"
    | "FORBIDDEN"
    | "STALE_VERSION"
    | "STALE_SNAPSHOT"
    | "INVALID_INPUT"
    | "RATE_LIMITED"
    | "POLICY_ASSET_PROTECTED"
    | "POLICY_MIN_HOLDING"
    | "POLICY_AMBIGUOUS_ASSET"
    | "POLICY_CONFIRMATION_REQUIRED";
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
   * Audit events, provider runs, work items, and plan headers for the activity feed.
   * The query does not append a row.
   *
   * @param session - Cookie session.
   * @returns Stored rows. Plan actions and provider bodies are not included.
   * @throws GatewayCallError when the token does not match.
   */
  listActivitySources(session: GatewaySession): Promise<ActivitySources>;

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

  /** Confirmed restrictions for this session. Soft-deleted rows are omitted. */
  listAssetPolicies(
    session: GatewaySession,
  ): Promise<{ ok: true; policies: AssetPolicy[]; snapshotVersion: number } | GatewayDenial>;

  /**
   * Persists a draft only. The snapshot counter does not move.
   * `proposedPolicy` was already checked against the session's holdings.
   */
  createAssetPolicyDraft(
    session: GatewaySession,
    input: {
      expectedSnapshotVersion: number;
      intent: AssetPolicyDraft["intent"];
      proposedPolicy: AssetPolicyProposal;
      matchedHoldingIds: string[];
      exactUserText: string;
      expiresAt: string;
      targetPolicyId?: string;
    },
  ): Promise<{ ok: true; draft: AssetPolicyDraft; auditEventId: string } | GatewayDenial>;

  /** Confirms a draft. A repeat call is idempotent and does not write a second audit row. */
  confirmAssetPolicyDraft(
    session: GatewaySession,
    input: { draftId: string; expectedSnapshotVersion: number },
  ): Promise<
    | {
        ok: true;
        policy: AssetPolicy;
        snapshotVersion: number;
        invalidatedPlanIds: string[];
        auditEventId: string;
        idempotentReplay: boolean;
      }
    | GatewayDenial
  >;

  /** Edits one policy. A relaxation without `confirmRelaxation` is denied. */
  patchAssetPolicy(
    session: GatewaySession,
    input: {
      policyId: string;
      expectedSnapshotVersion: number;
      confirmRelaxation: boolean;
      enabled?: boolean;
      rule?: AssetPolicy["rule"];
      minUnitsHeld?: string | null;
      collateralDisposition?: AssetPolicy["collateralDisposition"];
    },
  ): Promise<
    | {
        ok: true;
        policy: AssetPolicy;
        snapshotVersion: number;
        invalidatedPlanIds: string[];
        auditEventId: string;
        idempotentReplay: boolean;
      }
    | GatewayDenial
  >;

  /** Soft-deletes one policy when `confirmRemoval` is true. */
  deleteAssetPolicy(
    session: GatewaySession,
    input: { policyId: string; expectedSnapshotVersion: number; confirmRemoval: boolean },
  ): Promise<
    | {
        ok: true;
        policy: AssetPolicy;
        snapshotVersion: number;
        invalidatedPlanIds: string[];
        auditEventId: string;
        idempotentReplay: boolean;
      }
    | GatewayDenial
  >;

  /** Actions on a stored plan, including an invalidated one. Null when the plan is absent. */
  readStoredPlan(
    session: GatewaySession,
    planId: string,
  ): Promise<{ ok: true; actions: FundingAction[] | null } | GatewayDenial>;

  /** Appends a denied-sale audit row. Does not move money or a work item. */
  recordSaleDenial(
    session: GatewaySession,
    input: { reasonCode: string; evidenceRefs: string[]; workItemId?: string },
  ): Promise<{ ok: true; auditEventId: string } | GatewayDenial>;

  /**
   * Reads the parsed CREAO proposal stored for this session.
   *
   * @param session - Cookie session.
   * @param recoveryRunId - Id returned by `POST /api/recovery`.
   * @returns The stored fields, or null when this session has no row. Does not call CREAO.
   */
  readRecoveryResult(
    session: GatewaySession,
    recoveryRunId: string,
  ): Promise<{ ok: true; result: StoredRecoveryResult | null } | GatewayDenial>;

  /**
   * Stores a parsed recovery. A live `completed` row is kept when a later write is not one.
   *
   * @param session - Cookie session.
   * @param result - Fields copied from the adapter. Not `result.text` and not a raw body.
   * @returns `kept: true` when the stored live completion was left in place.
   */
  saveRecoveryResult(
    session: GatewaySession,
    result: StoredRecoveryResult,
  ): Promise<{ ok: true; kept: boolean } | GatewayDenial>;

  /**
   * Mints a single-use pairing code for this demo session.
   * The code is returned once. Convex stores only its hash. The snapshot counter does not move.
   */
  startExtensionPairing(
    session: GatewaySession,
  ): Promise<
    { ok: true; code: string; expiresAt: string; personaId: DemoPersonaId } | GatewayDenial
  >;

  /**
   * Exchanges a pairing code for a purchase-impact token.
   * `extensionOrigin` is the `chrome-extension://` origin. A replay or an expired code is a denial
   * and does not return a token.
   */
  completeExtensionPairing(input: { code: string; extensionOrigin: string }): Promise<
    | {
        ok: true;
        token: string;
        expiresAt: string;
        personaId: DemoPersonaId;
        scope: "purchase_impact";
        sessionId: string;
      }
    | GatewayDenial
  >;

  /**
   * Reads a capability. Revoked and expired tokens are denials. This does not read balances.
   */
  readExtensionCapability(input: { token: string; extensionOrigin: string }): Promise<
    | {
        ok: true;
        sessionId: string;
        personaId: DemoPersonaId;
        scope: "purchase_impact";
        expiresAt: string;
        snapshotVersion: number;
      }
    | GatewayDenial
  >;

  /**
   * Reads the workspace a purchase-impact capability may preview.
   *
   * @param input.token - Bearer token. Hashed by Convex. Not returned.
   * @param input.extensionOrigin - Paired `chrome-extension://` origin.
   * @returns The session workspace. Money fields are integer cents. The session secret is absent.
   * @throws GatewayCallError when the document does not match the workspace contract.
   * A revoked, expired, or foreign token is a denial and does not return balances.
   * Side effects: none.
   */
  readPurchaseImpactWorkspace(input: {
    token: string;
    extensionOrigin: string;
  }): Promise<{ ok: true; workspace: GatewayWorkspace } | GatewayDenial>;

  /** Revokes a capability. A second call stays revoked and does not write a second audit row. */
  revokeExtensionCapability(input: {
    token: string;
    extensionOrigin: string;
  }): Promise<{ ok: true; revoked: boolean } | GatewayDenial>;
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
