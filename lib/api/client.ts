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
  assistantRequestSchema,
  assistantResponseSchema,
  providerStatusResponseSchema,
  workActionRequestSchema,
  workActionResponseSchema,
  workspaceSnapshotSchema,
  type CreatePlanRequest,
  type CreatePlanResponse,
  type CreateSessionResponse,
  type DemoPersonaId,
  type InjectScenarioRequest,
  type InjectScenarioResponse,
  type AssistantResponse,
  type ProviderStatusResponse,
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
