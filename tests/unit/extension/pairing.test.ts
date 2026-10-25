/**
 * Pairing and capability tests T21–T23 and T28.
 * The gateway is the in-memory Convex backend. No network and no deploy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getActivity } from "@/app/api/activity/route";
import { POST as postActions } from "@/app/api/actions/route";
import { POST as postAssistant } from "@/app/api/assistant/route";
import { POST as postReset } from "@/app/api/demo/reset/route";
import { POST as postDisconnect } from "@/app/api/extension/disconnect/route";
import { POST as postComplete } from "@/app/api/extension/pair/complete/route";
import { POST as postStart } from "@/app/api/extension/pair/start/route";
import { POST as postLiquidation } from "@/app/api/liquidation/route";
import { POST as postPlan } from "@/app/api/plan/route";
import { DELETE as deletePolicy, PATCH as patchPolicy } from "@/app/api/policies/[policyId]/route";
import { POST as postPolicyDraft } from "@/app/api/policies/drafts/route";
import { GET as getPolicies, POST as postPolicies } from "@/app/api/policies/route";
import { GET as getProviders } from "@/app/api/providers/status/route";
import { POST as postImpact } from "@/app/api/purchase-impact/route";
import { GET as getRecovery, POST as postRecovery } from "@/app/api/recovery/route";
import { POST as postScenarios } from "@/app/api/scenarios/route";
import { GET as getSession, POST as postSession } from "@/app/api/session/route";
import { GET as getWorkspaceRoute } from "@/app/api/workspace/route";
import { discardProcessGateway, getGateway } from "@/app/api/_lib/gateway";
import { discardSharedMemory } from "@/app/api/_lib/memoryGateway";
import { extensionCorsHeaders, extensionOriginAllowed } from "@/app/api/_lib/extensionOrigin";
import { encodeDemoCookie } from "@/lib/auth/cookie";
import {
  extensionPairCompleteResponseSchema,
  extensionPairStartResponseSchema,
  purchaseDraftSchema,
  purchaseImpactResultSchema,
} from "@/lib/contracts";
import { PAIRING_CODE_TTL_MS } from "@/lib/extension/codes";
import { DEV_EXTENSION_ID } from "../../../extension/src/config";

const cookieState = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "liquidity_demo" && cookieState.value
        ? { name, value: cookieState.value }
        : undefined,
    set: () => undefined,
  }),
}));

const EXTENSION_ORIGIN = `chrome-extension://${DEV_EXTENSION_ID}`;

const draft = purchaseDraftSchema.parse({
  merchant: "example-merchant.test",
  siteOrigin: "https://www.example-merchant.test",
  title: "Cedar floor lamp",
  amountCents: 42800,
  currency: "USD",
  amountKind: "item_price",
  taxAndShippingIncluded: "unknown",
  extractionMethod: "manual",
  confidence: "high",
  intendedPurchaseOn: "2026-10-25",
});

interface ErrorBody {
  error?: { code?: string; message?: string; retryable?: boolean };
  affordability?: unknown;
  token?: unknown;
}

async function readBody(response: Response): Promise<ErrorBody> {
  return (await response.json()) as ErrorBody;
}

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function bearer(token = "not-a-capability"): Record<string, string> {
  return { authorization: `Bearer ${token}`, origin: EXTENSION_ORIGIN };
}

async function signInAlex() {
  const gateway = await getGateway();
  const created = await gateway.createSession("alex");
  if (!created.ok) throw new Error(created.message);
  cookieState.value = encodeDemoCookie({
    active: "alex",
    sessions: { alex: { sessionId: created.sessionId, sessionToken: created.sessionToken } },
  });
  return {
    gateway,
    session: { sessionId: created.sessionId, sessionToken: created.sessionToken },
  };
}

async function startCode(): Promise<string> {
  const response = await postStart(
    jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}),
  );
  expect(response.status).toBe(200);
  const body: unknown = await response.json();
  const parsed = extensionPairStartResponseSchema.parse(body);
  expect(parsed).not.toHaveProperty("token");
  return parsed.code;
}

async function completeCode(code: string, origin = EXTENSION_ORIGIN) {
  return postComplete(
    jsonRequest("http://127.0.0.1:3000/api/extension/pair/complete", { code }, { origin }),
  );
}

describe("extension pairing", () => {
  beforeEach(() => {
    process.env.LIQUIDITY_CONVEX_DRIVER = "memory";
    delete process.env.NEXT_PUBLIC_CONVEX_URL;
    process.env.LIQUIDITY_EXTENSION_ORIGINS = EXTENSION_ORIGIN;
    cookieState.value = undefined;
    discardSharedMemory();
    discardProcessGateway();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    discardSharedMemory();
    discardProcessGateway();
  });

  it("T21 rejects a replay and an expired code without issuing a token", async () => {
    const base = Date.parse("2026-10-25T12:00:00.000Z");
    const now = vi.spyOn(Date, "now").mockReturnValue(base);
    await signInAlex();
    const code = await startCode();

    const foreign = await completeCode(code, `chrome-extension://${"b".repeat(32)}`);
    expect(foreign.status).toBe(403);
    expect((await readBody(foreign)).token).toBeUndefined();

    const first = await completeCode(code);
    expect(first.status).toBe(200);
    const issued = extensionPairCompleteResponseSchema.parse(await first.json());
    expect(issued.scope).toBe("purchase_impact");
    expect(issued.token).toMatch(/^[a-f0-9]{64}$/);
    expect(first.headers.get("access-control-allow-origin")).toBe(EXTENSION_ORIGIN);

    const replay = await completeCode(code);
    expect(replay.status).toBe(401);
    const replayBody = await readBody(replay);
    expect(replayBody.error?.code).toBe("UNAUTHENTICATED");
    expect(replayBody.token).toBeUndefined();
    expect(replayBody.error?.message).toBe("Pairing code is not valid.");

    const later = base + 60_000;
    now.mockReturnValue(later);
    const expiring = await startCode();
    now.mockReturnValue(later + PAIRING_CODE_TTL_MS);
    const expired = await completeCode(expiring);
    expect(expired.status).toBe(401);
    const expiredBody = await readBody(expired);
    expect(expiredBody.error?.code).toBe("UNAUTHENTICATED");
    expect(expiredBody.token).toBeUndefined();
  });

  it("T22 returns 403 for a bearer token on mutating routes and does not reset memory", async () => {
    const { gateway, session } = await signInAlex();
    const before = await gateway.readSession(session);
    const calls: Array<[string, Promise<Response>]> = [
      ["actions", postActions(jsonRequest("http://127.0.0.1:3000/api/actions", {}, bearer()))],
      [
        "scenarios",
        postScenarios(jsonRequest("http://127.0.0.1:3000/api/scenarios", {}, bearer())),
      ],
      ["plan", postPlan(jsonRequest("http://127.0.0.1:3000/api/plan", {}, bearer()))],
      [
        "assistant",
        postAssistant(jsonRequest("http://127.0.0.1:3000/api/assistant", {}, bearer())),
      ],
      ["recovery", postRecovery(jsonRequest("http://127.0.0.1:3000/api/recovery", {}, bearer()))],
      [
        "liquidation",
        postLiquidation(jsonRequest("http://127.0.0.1:3000/api/liquidation", {}, bearer())),
      ],
      ["policies", postPolicies(jsonRequest("http://127.0.0.1:3000/api/policies", {}, bearer()))],
      [
        "drafts",
        postPolicyDraft(jsonRequest("http://127.0.0.1:3000/api/policies/drafts", {}, bearer())),
      ],
      [
        "patch",
        patchPolicy(jsonRequest("http://127.0.0.1:3000/api/policies/x", {}, bearer()), {
          params: Promise.resolve({ policyId: "x" }),
        }),
      ],
      [
        "delete",
        deletePolicy(jsonRequest("http://127.0.0.1:3000/api/policies/x", {}, bearer()), {
          params: Promise.resolve({ policyId: "x" }),
        }),
      ],
      ["session", postSession(jsonRequest("http://127.0.0.1:3000/api/session", {}, bearer()))],
      ["reset", postReset(jsonRequest("http://127.0.0.1:3000/api/demo/reset", {}, bearer()))],
      [
        "pair-start",
        postStart(jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}, bearer())),
      ],
    ];
    for (const [name, pending] of calls) {
      const response = await pending;
      expect(response.status, name).toBe(403);
      expect((await readBody(response)).error?.code).toBe("FORBIDDEN");
    }
    const gets = [
      getActivity(new Request("http://127.0.0.1:3000/api/activity", { headers: bearer() })),
      getRecovery(new Request("http://127.0.0.1:3000/api/recovery", { headers: bearer() })),
      getSession(new Request("http://127.0.0.1:3000/api/session", { headers: bearer() })),
      getWorkspaceRoute(new Request("http://127.0.0.1:3000/api/workspace", { headers: bearer() })),
      getProviders(
        new Request("http://127.0.0.1:3000/api/providers/status", { headers: bearer() }),
      ),
      getPolicies(new Request("http://127.0.0.1:3000/api/policies", { headers: bearer() })),
    ];
    for (const pending of gets) {
      const response = await pending;
      expect(response.status).toBe(403);
    }
    const after = await gateway.readSession(session);
    expect(after.snapshotVersion).toBe(before.snapshotVersion);
    expect(after.sessionId).toBe(before.sessionId);
  });

  it("T23 rejects a revoked capability and an expired capability", async () => {
    const base = Date.parse("2026-10-25T12:00:00.000Z");
    const now = vi.spyOn(Date, "now").mockReturnValue(base);
    await signInAlex();
    const code = await startCode();
    const paired = extensionPairCompleteResponseSchema.parse(
      await (await completeCode(code)).json(),
    );

    const disconnect = await postDisconnect(
      jsonRequest("http://127.0.0.1:3000/api/extension/disconnect", {}, bearer(paired.token)),
    );
    expect(disconnect.status).toBe(200);

    const revoked = await postImpact(
      jsonRequest(
        "http://127.0.0.1:3000/api/purchase-impact",
        { purchase: draft },
        bearer(paired.token),
      ),
    );
    expect(revoked.status).toBe(401);
    const revokedBody = await readBody(revoked);
    expect(revokedBody.error?.message).toBe("Extension capability is not valid.");
    expect(revokedBody.affordability).toBeUndefined();

    now.mockReturnValue(base);
    const second = await startCode();
    const again = extensionPairCompleteResponseSchema.parse(
      await (await completeCode(second)).json(),
    );
    now.mockReturnValue(Date.parse(again.expiresAt) + 1000);
    const stale = await postImpact(
      jsonRequest(
        "http://127.0.0.1:3000/api/purchase-impact",
        { purchase: draft },
        bearer(again.token),
      ),
    );
    expect(stale.status).toBe(401);
    expect((await readBody(stale)).error?.code).toBe("UNAUTHENTICATED");
  });

  it("T28 returns the same preview twice and does not write a forecast or a ledger row", async () => {
    const opened = await signInAlex();
    const code = await startCode();
    const paired = extensionPairCompleteResponseSchema.parse(
      await (await completeCode(code)).json(),
    );
    const before = JSON.stringify(await opened.gateway.getWorkspace(opened.session));
    const hashes: string[] = [];

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await postImpact(
        jsonRequest(
          "http://127.0.0.1:3000/api/purchase-impact",
          { purchase: draft, paymentMethod: "checking" },
          bearer(paired.token),
        ),
      );
      expect(response.status).toBe(200);
      const body = purchaseImpactResultSchema.parse(await response.json());
      expect(body.purchase.amountCents).toBe(draft.amountCents);
      expect(body.immediate.debitCashDeltaCents).toBe(-draft.amountCents);
      hashes.push(body.scenarioHash);
    }

    expect(hashes[0]).toBe(hashes[1]);
    const after = JSON.stringify(await opened.gateway.getWorkspace(opened.session));
    expect(after).toBe(before);
  });

  it("rate-limits a sixth pairing code and ignores a wildcard origin", async () => {
    await signInAlex();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(
        (await postStart(jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}))).status,
      ).toBe(200);
    }
    const limited = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}),
    );
    expect(limited.status).toBe(429);
    expect((await readBody(limited)).error?.code).toBe("RATE_LIMITED");

    process.env.LIQUIDITY_EXTENSION_ORIGINS = "*";
    expect(extensionOriginAllowed(EXTENSION_ORIGIN)).toBe(false);
    expect(extensionOriginAllowed("*")).toBe(false);
    const headers = extensionCorsHeaders(
      new Request("http://127.0.0.1:3000/api/extension/pair/complete", {
        headers: { origin: EXTENSION_ORIGIN },
      }),
    );
    expect(headers.get("access-control-allow-origin")).toBeNull();
  });

  it("maps the on-screen persona onto a seeded workspace", async () => {
    const jeronimo = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "jeronimo" }),
    );
    expect(jeronimo.status).toBe(200);
    const jeronimoBody = extensionPairStartResponseSchema.parse(await jeronimo.json());
    expect(jeronimoBody.personaId).toBe("alex");
    expect(jeronimoBody).not.toHaveProperty("token");
    const jeronimoPaired = extensionPairCompleteResponseSchema.parse(
      await (await completeCode(jeronimoBody.code)).json(),
    );
    expect(jeronimoPaired.personaId).toBe("alex");
    expect(jeronimoPaired.scope).toBe("purchase_impact");

    const jordan = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "jordan" }),
    );
    expect(extensionPairStartResponseSchema.parse(await jordan.json()).personaId).toBe("jordan");

    const ishayu = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "ishayu" }),
    );
    expect(extensionPairStartResponseSchema.parse(await ishayu.json()).personaId).toBe("jordan");

    const custom = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "custom" }),
    );
    expect(extensionPairStartResponseSchema.parse(await custom.json()).personaId).toBe("alex");

    const unknown = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "guest" }),
    );
    expect(unknown.status).toBe(400);
    expect((await readBody(unknown)).error?.code).toBe("INVALID_INPUT");

    const missing = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}),
    );
    expect(missing.status).toBe(401);
    expect((await readBody(missing)).error?.code).toBe("UNAUTHENTICATED");
  });

  it("pairs the screen workspace even when the cookie is a different persona", async () => {
    const gateway = await getGateway();
    const created = await gateway.createSession("jordan");
    if (!created.ok) throw new Error(created.message);
    cookieState.value = encodeDemoCookie({
      active: "jordan",
      sessions: {
        jordan: { sessionId: created.sessionId, sessionToken: created.sessionToken },
      },
    });
    const started = await postStart(
      jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", { screen: "jeronimo" }),
    );
    expect(started.status).toBe(200);
    const body = extensionPairStartResponseSchema.parse(await started.json());
    expect(body.personaId).toBe("alex");
    const paired = extensionPairCompleteResponseSchema.parse(
      await (await completeCode(body.code)).json(),
    );
    expect(paired.personaId).toBe("alex");
  });
});
