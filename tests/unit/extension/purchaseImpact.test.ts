/**
 * Purchase-impact route. T18, T20, T24–T26, and the rate limit.
 * The gateway is the in-memory Convex backend. No provider call and no deploy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postComplete } from "@/app/api/extension/pair/complete/route";
import { POST as postStart } from "@/app/api/extension/pair/start/route";
import { POST as postImpact } from "@/app/api/purchase-impact/route";
import { discardProcessGateway, getGateway } from "@/app/api/_lib/gateway";
import { discardSharedMemory } from "@/app/api/_lib/memoryGateway";
import { encodeDemoCookie } from "@/lib/auth/cookie";
import {
  extensionPairCompleteResponseSchema,
  extensionPairStartResponseSchema,
  purchaseDraftSchema,
  purchaseImpactResultSchema,
  type DemoPersonaId,
  type PurchaseDraft,
  type PurchaseImpactResult,
} from "@/lib/contracts";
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

function draft(amountCents: number): PurchaseDraft {
  return purchaseDraftSchema.parse({
    merchant: "example-merchant.test",
    siteOrigin: "https://www.example-merchant.test",
    title: "Reviewed item",
    amountCents,
    currency: "USD",
    amountKind: "user_entered",
    taxAndShippingIncluded: true,
    extractionMethod: "manual",
    confidence: "high",
    intendedPurchaseOn: "2026-10-25",
  });
}

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function signIn(personaId: DemoPersonaId) {
  const gateway = await getGateway();
  const created = await gateway.createSession(personaId);
  if (!created.ok) throw new Error(created.message);
  cookieState.value = encodeDemoCookie({
    active: personaId,
    sessions: { [personaId]: { sessionId: created.sessionId, sessionToken: created.sessionToken } },
  });
  return {
    gateway,
    session: { sessionId: created.sessionId, sessionToken: created.sessionToken },
  };
}

async function pair(): Promise<string> {
  const started = await postStart(jsonRequest("http://127.0.0.1:3000/api/extension/pair/start", {}));
  expect(started.status).toBe(200);
  const code = extensionPairStartResponseSchema.parse(await started.json()).code;
  const completed = await postComplete(
    jsonRequest(
      "http://127.0.0.1:3000/api/extension/pair/complete",
      { code },
      { origin: EXTENSION_ORIGIN },
    ),
  );
  expect(completed.status).toBe(200);
  return extensionPairCompleteResponseSchema.parse(await completed.json()).token;
}

async function impact(
  token: string,
  purchase: PurchaseDraft,
  paymentMethod?: "checking" | "credit_card",
): Promise<PurchaseImpactResult> {
  const response = await postImpact(
    jsonRequest(
      "http://127.0.0.1:3000/api/purchase-impact",
      paymentMethod ? { purchase, paymentMethod } : { purchase },
      { authorization: `Bearer ${token}`, origin: EXTENSION_ORIGIN },
    ),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("access-control-allow-origin")).toBe(EXTENSION_ORIGIN);
  return purchaseImpactResultSchema.parse(await response.json());
}

describe("purchase impact", () => {
  beforeEach(() => {
    process.env.LIQUIDITY_CONVEX_DRIVER = "memory";
    delete process.env.NEXT_PUBLIC_CONVEX_URL;
    process.env.LIQUIDITY_EXTENSION_ORIGINS = EXTENSION_ORIGIN;
    cookieState.value = undefined;
    discardSharedMemory();
    discardProcessGateway();
  });

  afterEach(() => {
    discardSharedMemory();
    discardProcessGateway();
  });

  it("T18 and T20 keep the issued statement and move checking only for debit", async () => {
    await signIn("alex");
    const token = await pair();
    const purchase = draft(30_000);
    const open = await impact(token, purchase);
    const debit = await impact(token, purchase, "checking");
    const card = await impact(token, purchase, "credit_card");

    expect(open.affordability).toBe("insufficient_data");
    expect(open.rejectionReasons).toContain("payment_method_required");
    expect(open.immediate.debitCashDeltaCents).toBeUndefined();

    expect(debit.immediate.debitCashDeltaCents).toBe(-30_000);
    expect(debit.purchase.amountCents).toBe(30_000);
    expect(debit.safeToSpend.beforeCents).toBe(29_100);
    expect(debit.safeToSpend.afterCents).toBeLessThan(0);
    expect(debit.safeToSpend.afterCents).not.toBe(
      Math.min(...debit.withPurchaseForecast.map((point) => point.protectedClosingCents)),
    );

    expect(card.immediate.debitCashDeltaCents).toBeUndefined();
    expect(card.immediate.cardAvailableCreditDeltaCents).toBeUndefined();
    expect(card.warningCodes).toContain("card_available_credit_unknown");
    expect(card.paymentTiming.nextStatementDueCents).toBe(300_000);
    expect(card.paymentTiming.projectedPurchasePayableOn).toBe("2026-12-05");
    expect(card.paymentTiming.timingConfidence).toBe("estimated");
    expect(card.safeToSpend.beforeCents).toBe(29_100);
    expect(card.safeToSpend.afterCents).not.toBe(debit.safeToSpend.afterCents);
    expect(card.safeToSpend.afterCents === null || card.safeToSpend.afterCents >= 0).toBe(true);

    const onPurchase = "2026-10-25";
    const untouched = open.withPurchaseForecast.find((point) => point.date === onPurchase);
    const cardDay = card.withPurchaseForecast.find((point) => point.date === onPurchase);
    const debitDay = debit.withPurchaseForecast.find((point) => point.date === onPurchase);
    expect(cardDay?.checkingClosingCents).toBe(untouched?.checkingClosingCents);
    expect(debitDay?.checkingClosingCents).toBe((cardDay?.checkingClosingCents ?? 0) - 30_000);
  });

  it("T24 previews from the stored snapshot when providers are not connected", async () => {
    const opened = await signIn("alex");
    const token = await pair();
    const before = await opened.gateway.getWorkspace(opened.session);
    expect(before.snapshot.providerStatuses.every((row) => row.status === "not_configured")).toBe(
      true,
    );
    const result = await impact(token, draft(30_000), "checking");
    expect(result.baselineForecast.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain("connected");
    expect(JSON.stringify(result)).not.toContain("liveCallVerified");
    const after = await opened.gateway.getWorkspace(opened.session);
    expect(after.snapshot.providerStatuses).toEqual(before.snapshot.providerStatuses);
    expect(JSON.stringify(after.snapshot)).toBe(JSON.stringify(before.snapshot));
  });

  it("T25 recomputes when the amount changes from $300 to $2,000", async () => {
    await signIn("alex");
    const token = await pair();
    const small = await impact(token, draft(30_000), "checking");
    const large = await impact(token, draft(200_000), "checking");
    expect(small.immediate.debitCashDeltaCents).toBe(-30_000);
    expect(large.immediate.debitCashDeltaCents).toBe(-200_000);
    expect(small.purchase.amountCents).toBe(30_000);
    expect(large.purchase.amountCents).toBe(200_000);
    expect(small.scenarioHash).not.toBe(large.scenarioHash);
    const onPurchase = "2026-10-25";
    const smallDay = small.withPurchaseForecast.find((point) => point.date === onPurchase);
    const largeDay = large.withPurchaseForecast.find((point) => point.date === onPurchase);
    expect(largeDay?.checkingClosingCents).toBe((smallDay?.checkingClosingCents ?? 0) - 170_000);
  });

  it("T26 uses the delayed workspace and does not reuse Alex for Jordan", async () => {
    const alex = await signIn("alex");
    const alexToken = await pair();
    const beforeDelay = await impact(alexToken, draft(30_000), "checking");
    expect(beforeDelay.workspaceVersion).toBe(1);

    const injected = await alex.gateway.injectScenario(alex.session, 1, "payroll_delayed");
    expect(injected.ok).toBe(true);
    if (!injected.ok) return;
    const delayed = await impact(alexToken, draft(30_000), "checking");
    expect(delayed.workspaceVersion).toBe(injected.snapshotVersion);
    expect(delayed.workspaceVersion).not.toBe(beforeDelay.workspaceVersion);
    expect(delayed.scenarioHash).not.toBe(beforeDelay.scenarioHash);
    expect(delayed.asOfDate).toBe("2026-10-24");

    const jordan = await signIn("jordan");
    const jordanToken = await pair();
    const jordanBefore = JSON.stringify(await jordan.gateway.getWorkspace(jordan.session));
    const jordanImpact = await impact(jordanToken, draft(30_000), "checking");
    expect(jordanImpact.scenarioHash).not.toBe(delayed.scenarioHash);
    expect(jordanImpact.workspaceVersion).toBe(1);
    const jordanAfter = JSON.stringify(await jordan.gateway.getWorkspace(jordan.session));
    expect(jordanAfter).toBe(jordanBefore);
  });

  it("accepts the demo cookie and rejects a thirty-first preview", async () => {
    const opened = await signIn("alex");
    const cookieResponse = await postImpact(
      jsonRequest("http://127.0.0.1:3000/api/purchase-impact", {
        purchase: draft(30_000),
        paymentMethod: "checking",
      }),
    );
    expect(cookieResponse.status).toBe(200);
    const cookieBody = purchaseImpactResultSchema.parse(await cookieResponse.json());
    expect(cookieBody.immediate.debitCashDeltaCents).toBe(-30_000);

    const token = await pair();
    for (let attempt = 0; attempt < 29; attempt += 1) {
      const response = await postImpact(
        jsonRequest(
          "http://127.0.0.1:3000/api/purchase-impact",
          { purchase: draft(1_500), paymentMethod: "checking" },
          { authorization: `Bearer ${token}`, origin: EXTENSION_ORIGIN },
        ),
      );
      expect(response.status).toBe(200);
    }
    const limited = await postImpact(
      jsonRequest(
        "http://127.0.0.1:3000/api/purchase-impact",
        { purchase: draft(1_500), paymentMethod: "checking" },
        { authorization: `Bearer ${token}`, origin: EXTENSION_ORIGIN },
      ),
    );
    expect(limited.status).toBe(429);
    const body = (await limited.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("RATE_LIMITED");
    const after = await opened.gateway.getWorkspace(opened.session);
    expect(after.snapshot.snapshotVersion).toBe(1);
  });
});
