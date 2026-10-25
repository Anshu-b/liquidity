/**
 * @module
 * Browser client for the BFF.
 *
 * Calls same-origin route handlers with the HttpOnly cookie. It does not
 * import the finance engine. Live Convex subscriptions live in `live.ts`,
 * which is the only browser module that opens a Convex socket.
 */
import {
  createPlanRequestSchema,
  createPlanResponseSchema,
  createSessionRequestSchema,
  createSessionResponseSchema,
  injectScenarioRequestSchema,
  injectScenarioResponseSchema,
  assetPolicyDraftResponseSchema,
  assetPolicyMutationResponseSchema,
  assistantRequestSchema,
  assistantResponseSchema,
  confirmAssetPolicyRequestSchema,
  createAssetPolicyDraftRequestSchema,
  deleteAssetPolicyRequestSchema,
  activityFeedResponseSchema,
  providerStatusResponseSchema,
  recoveryStatusResponseSchema,
  startRecoveryRequestSchema,
  startRecoveryResponseSchema,
  workActionRequestSchema,
  workActionResponseSchema,
  scenarioPreviewRequestSchema,
  scenarioPreviewResponseSchema,
  workspaceSnapshotSchema,
  type CreatePlanRequest,
  type CreatePlanResponse,
  type CreateSessionResponse,
  type DemoPersonaId,
  type InjectScenarioRequest,
  type InjectScenarioResponse,
  type AssetPolicyDraftResponse,
  type AssetPolicyMutationResponse,
  type ActivityFeedResponse,
  type AssistantResponse,
  type CreateAssetPolicyDraftRequest,
  type ProviderStatusResponse,
  type RecoveryStatusResponse,
  type StartRecoveryRequest,
  type StartRecoveryResponse,
  type ScenarioPreviewRequest,
  type ScenarioPreviewResponse,
  type WorkActionRequest,
  type WorkActionResponse,
  type WorkspaceSnapshot,
} from "@/lib/contracts";
import { apiErrorBodySchema, type ApiErrorBody } from "@/lib/contracts";

/** Thrown when a route returns the error envelope or a non-JSON failure. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;

  /**
   * @param status - HTTP status.
   * @param message - Safe message.
   * @param body - Parsed envelope, when the route sent one.
   */
  constructor(status: number, message: string, body: ApiErrorBody | null) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Material the browser needs for `ConvexClient.onUpdate`.
 * Absent when the server is using the in-memory gateway and there is no socket.
 */
export interface LiveSubscription {
  sessionId: string;
  sessionToken: string;
  /** Set only when the server is talking to a Convex deployment the browser can reach. */
  convexUrl: string | null;
}

/** A successful BFF call plus the subscription headers, which are not part of the JSON schema. */
export interface ClientResult<T> {
  body: T;
  live: LiveSubscription | null;
}

/**
 * Loads the current session's workspace through `/api/workspace`.
 *
 * @returns The snapshot. Money fields are integer cents.
 * @throws ApiClientError when the cookie is missing or the body is not the snapshot.
 * Side effects: `GET /api/workspace` with credentials. Does not read Convex itself.
 */
export function fetchWorkspace(): Promise<ClientResult<WorkspaceSnapshot>> {
  return requestJson("/api/workspace", { method: "GET" }, workspaceSnapshotSchema);
}

/**
 * Opens or resumes a demo session.
 *
 * @param personaId - `alex` or `jordan`. The server clones that seed.
 * @param reset - When true, the current cookie must already own the session being reset.
 * @returns The contract body. The token, when a socket is available, is on `live`.
 * @throws ApiClientError on 4xx or 5xx.
 * Side effects: `POST /api/session`. Sets the HttpOnly cookie via the response.
 */
export function createDemoSession(
  personaId: DemoPersonaId,
  reset = false,
): Promise<ClientResult<CreateSessionResponse>> {
  const body = createSessionRequestSchema.parse({ personaId, ...(reset ? { reset: true } : {}) });
  return requestJson(
    "/api/session",
    { method: "POST", body: JSON.stringify(body) },
    createSessionResponseSchema,
  );
}

/**
 * Injects one scenario event.
 *
 * @param input - Event name and the counter the screen last saw. Cents are not in this body.
 * @returns The new counter. The paycheck date is not in the response; the next plan computes it.
 * @throws ApiClientError, including 409 when the counter is stale.
 * Side effects: `POST /api/scenarios`.
 */
export function injectScenario(
  input: InjectScenarioRequest,
): Promise<ClientResult<InjectScenarioResponse>> {
  return requestJson(
    "/api/scenarios",
    { method: "POST", body: JSON.stringify(injectScenarioRequestSchema.parse(input)) },
    injectScenarioResponseSchema,
  );
}

/**
 * Computes a plan.
 *
 * @param input - Obligation ids, horizon in days, and the snapshot counter.
 * @param stress - `0.25` runs the engine's market-drop stress. `0` prices unstressed marks.
 *   Omitted lets recorded scenario events decide.
 * @returns The plan, candidates, and daily forecast. Costs are integer cents.
 * @throws ApiClientError.
 * Side effects: `POST /api/plan`.
 */
export function createPlan(
  input: CreatePlanRequest,
  stress?: 0 | 0.25,
): Promise<ClientResult<CreatePlanResponse>> {
  const headers = new Headers({ "content-type": "application/json" });
  if (stress !== undefined) headers.set("x-liquidity-stress", String(stress));
  return requestJson(
    "/api/plan",
    {
      method: "POST",
      headers,
      body: JSON.stringify(createPlanRequestSchema.parse(input)),
    },
    createPlanResponseSchema,
  );
}

/**
 * Records an approval, rejection, or cancel. `execute` is sent only by tests
 * that expect 403.
 *
 * @param input - Work item id, action, counter, and idempotency key.
 * @returns The new work-item state. `POSTED` is not a success value from the browser.
 * @throws ApiClientError. Browser `execute` is 403.
 * Side effects: `POST /api/actions`.
 */
export function postWorkAction(
  input: WorkActionRequest,
): Promise<ClientResult<WorkActionResponse>> {
  return requestJson(
    "/api/actions",
    { method: "POST", body: JSON.stringify(workActionRequestSchema.parse(input)) },
    workActionResponseSchema,
  );
}

/**
 * Reads provider status.
 *
 * @returns Every provider. `not_configured` is the current registry output.
 * @throws ApiClientError.
 * Side effects: `GET /api/providers/status`.
 */
/**
 * Asks the assistant to explain the stored plan.
 *
 * @param input - The question, optional plan id, and the snapshot counter.
 * @returns The answer string and provenance. The answer is not a funding plan.
 * @throws ApiClientError.
 * Side effects: `POST /api/assistant`.
 */
/**
 * Confirms a restriction draft.
 *
 * @param input - Draft id and the snapshot counter the screen last saw.
 * @returns The saved policy and the new counter. Money is not moved.
 * @throws ApiClientError `409` when the snapshot changed.
 * Side effects: `POST /api/policies`.
 */
export function confirmPolicy(input: {
  draftId: string;
  expectedSnapshotVersion: number;
}): Promise<AssetPolicyMutationResponse> {
  const body = confirmAssetPolicyRequestSchema.parse(input);
  return requestJson(
    "/api/policies",
    { method: "POST", body: JSON.stringify(body) },
    assetPolicyMutationResponseSchema,
  ).then((result) => result.body);
}

/**
 * Creates a restriction draft from a holding or a sentence.
 *
 * @param input - Structured fields plus the sentence shown on the card.
 * @returns The draft. The policy is not saved.
 * @throws ApiClientError when the holding does not resolve.
 * Side effects: `POST /api/policies/drafts`.
 */
export function createPolicyDraft(
  input: CreateAssetPolicyDraftRequest,
): Promise<AssetPolicyDraftResponse> {
  const body = createAssetPolicyDraftRequestSchema.parse(input);
  return requestJson(
    "/api/policies/drafts",
    { method: "POST", body: JSON.stringify(body) },
    assetPolicyDraftResponseSchema,
  ).then((result) => result.body);
}

/**
 * Soft-deletes a restriction after the person confirms removal.
 *
 * @param policyId - Policy id from the snapshot.
 * @param input - Counter and the required confirmation flag.
 * @returns The disabled policy and the new counter.
 * @throws ApiClientError when the counter is stale.
 * Side effects: `DELETE /api/policies/:policyId`.
 */
export function deletePolicy(
  policyId: string,
  input: { expectedSnapshotVersion: number; confirmRemoval: true },
): Promise<AssetPolicyMutationResponse> {
  const body = deleteAssetPolicyRequestSchema.parse(input);
  return requestJson(
    `/api/policies/${encodeURIComponent(policyId)}`,
    { method: "DELETE", body: JSON.stringify(body) },
    assetPolicyMutationResponseSchema,
  ).then((result) => result.body);
}

export function askAssistant(input: {
  message: string;
  planId?: string;
  expectedSnapshotVersion: number;
}): Promise<AssistantResponse> {
  const body = assistantRequestSchema.parse(input);
  return requestJson(
    "/api/assistant",
    { method: "POST", body: JSON.stringify(body) },
    assistantResponseSchema,
  ).then((result) => result.body);
}

/**
 * Starts a CREAO recovery for one work item.
 *
 * @param input - Work item id and the snapshot counter the screen last saw.
 * @returns The run id and `pending` or `failed`. The poll is not finished.
 * @throws ApiClientError, including 409 when the counter is stale.
 * Side effects: `POST /api/recovery`.
 */
export function startRecovery(
  input: StartRecoveryRequest,
): Promise<ClientResult<StartRecoveryResponse>> {
  return requestJson(
    "/api/recovery",
    { method: "POST", body: JSON.stringify(startRecoveryRequestSchema.parse(input)) },
    startRecoveryResponseSchema,
  );
}

/**
 * Reads one recovery this session started.
 *
 * @param recoveryRunId - Id from `startRecovery`.
 * @returns Status, provenance, and the six proposal fields when they exist.
 *   A fixture body is not a finished sponsor run.
 * @throws ApiClientError when the id is unknown or the body is not the contract.
 * Side effects: `GET /api/recovery`.
 */
export function fetchRecovery(recoveryRunId: string): Promise<RecoveryStatusResponse> {
  const query = new URLSearchParams({ recoveryRunId });
  return requestJson(
    `/api/recovery?${query.toString()}`,
    { method: "GET" },
    recoveryStatusResponseSchema,
  ).then((result) => result.body);
}

/**
 * Loads one page of stored activity.
 *
 * @param input.limit - Page size, 1–100. Omitted uses the server default.
 * @param input.cursor - Cursor from the previous page. Omitted reads the oldest page.
 * @returns Events oldest first. The call does not append an audit row.
 * @throws ApiClientError when the cookie is missing, the cursor is unknown, or a bearer token is sent.
 * Side effects: `GET /api/activity` with credentials.
 */
export function fetchActivity(
  input: {
    limit?: number;
    cursor?: string;
  } = {},
): Promise<ActivityFeedResponse> {
  const query = new URLSearchParams();
  if (input.limit !== undefined) query.set("limit", String(input.limit));
  if (input.cursor) query.set("cursor", input.cursor);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return requestJson(`/api/activity${suffix}`, { method: "GET" }, activityFeedResponseSchema).then(
    (result) => result.body,
  );
}

/**
 * Dry-run a draft scenario for the cookie session.
 *
 * @param input - Snapshot counter, nonce, horizon, and draft changes. Amounts are cents.
 * @param signal - Aborts the fetch when a newer edit supersedes it.
 * @returns The preview body. It is not a stored plan.
 * @throws ApiClientError when the session is missing, the version is stale, or the body is rejected.
 * Side effects: `POST /api/scenario-preview`. Does not inject an event.
 */
export function previewScenario(
  input: ScenarioPreviewRequest,
  signal?: AbortSignal,
): Promise<ScenarioPreviewResponse> {
  const body = scenarioPreviewRequestSchema.parse(input);
  return requestJson(
    "/api/scenario-preview",
    { method: "POST", body: JSON.stringify(body), signal },
    scenarioPreviewResponseSchema,
  ).then((result) => result.body);
}

export function fetchProviderStatus(): Promise<ProviderStatusResponse> {
  return requestJson("/api/providers/status", { method: "GET" }, providerStatusResponseSchema).then(
    (result) => result.body,
  );
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  schema: { parse: (value: unknown) => T },
): Promise<ClientResult<T>> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  const text = await response.text();
  const payload: unknown = text.length === 0 ? null : JSON.parse(text);
  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(payload);
    const message = parsed.success ? parsed.data.error.message : "The request failed.";
    throw new ApiClientError(response.status, message, parsed.success ? parsed.data : null);
  }
  return { body: schema.parse(payload), live: readLive(response) };
}

function readLive(response: Response): LiveSubscription | null {
  const sessionId = response.headers.get("x-demo-session-id");
  const sessionToken = response.headers.get("x-demo-session-token");
  if (!sessionId || !sessionToken) return null;
  const mode = response.headers.get("x-liquidity-live");
  const convexUrl = response.headers.get("x-liquidity-convex-url");
  return {
    sessionId,
    sessionToken,
    convexUrl: mode === "convex" && convexUrl ? convexUrl : null,
  };
}
