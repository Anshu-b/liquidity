/**
 * Nessie sandbox adapter. Fetch is stubbed. No key is required.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  cents,
  financialAccountSchema,
  nessieTransferResultSchema,
  transactionSchema,
} from "@/lib/contracts";
import { createNessieAdapter } from "@/lib/providers";
import { EMPTY_SANDBOX_REASON } from "@/lib/providers/nessie/ids";
import { memoryNessieSeedStore, seedNessieSandbox } from "@/lib/providers/nessie/seed";
import { dollarsToCents } from "@/lib/providers/nessie/money";

const account = JSON.parse(
  readFileSync(new URL("./fixtures/nessie-account.json", import.meta.url), "utf8"),
) as Record<string, unknown>;
const purchase = JSON.parse(
  readFileSync(new URL("./fixtures/nessie-purchase.json", import.meta.url), "utf8"),
) as unknown;
const deposit = JSON.parse(
  readFileSync(new URL("./fixtures/nessie-deposit.json", import.meta.url), "utf8"),
) as unknown;
const transfer = JSON.parse(
  readFileSync(new URL("./fixtures/nessie-transfer.json", import.meta.url), "utf8"),
) as unknown;

const KEY = "super-secret-nessie-key";
const LIVE_ENV = {
  NESSIE_API_KEY: KEY,
  LIQUIDITY_PROVIDER_MODE: "live",
  NESSIE_ALEX_CUSTOMER_ID: "customer-alex",
};

describe("dollarsToCents", () => {
  it("converts recorded dollar amounts to integer cents", () => {
    expect(dollarsToCents(1_800)).toBe(180_000);
    expect(dollarsToCents(10.1)).toBe(1_010);
    expect(dollarsToCents(19.99)).toBe(1_999);
    expect(dollarsToCents(-1.25)).toBe(-125);
  });
});

describe("fixture mode", () => {
  it("returns Alex and Jordan balances without calling the network", async () => {
    const fetchImpl = vi.fn();
    const adapter = createNessieAdapter({ env: {}, fetchImpl });
    const accounts = await adapter.listAccounts();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(accounts.map((row) => row.balanceCents)).toEqual([180_000, 600_000, 400_000, 800_000]);
    expect(accounts.every((row) => row.provenance === "fixture")).toBe(true);
    const mapped = await adapter.readFinancialAccounts("alex");
    expect(mapped).toHaveLength(2);
    for (const row of mapped) {
      const parsed = financialAccountSchema.parse(row);
      expect(parsed.executionEnabled).toBe(false);
      expect(parsed.observation.origin).toBe("scenario");
      expect(parsed.providerAccountId).toBeUndefined();
    }
    const activity = await adapter.readActivity({
      personaId: "alex",
      accountId: "fixture-alex-checking",
      providerAccountId: "fixture-alex-checking",
      accountKind: "checking",
    });
    expect(activity.provenance).toBe("fixture");
    expect(activity.transactions.map((row) => transactionSchema.parse(row).kind)).toEqual([
      "income",
      "expense",
    ]);
    const moved = await adapter.transfer({
      fromProviderAccountId: "fixture-alex-savings",
      toProviderAccountId: "fixture-alex-checking",
      amountCents: cents(62_500),
      idempotencyKey: "idem-key-123456",
      description: "Fixture transfer",
    });
    expect(moved.status).toBe("failed");
    expect(moved.provenance).toBe("fixture");
    expect(nessieTransferResultSchema.safeParse({ ...moved, status: "posted" }).success).toBe(
      false,
    );
  });
});

describe("live mode", () => {
  it("maps a recorded account, purchase, and deposit into contract types", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      const path = new URL(String(url)).pathname;
      if (path.endsWith("/purchases")) return json([purchase]);
      if (path.endsWith("/deposits")) return json([deposit]);
      if (path.endsWith("/accounts")) return json([account]);
      return json(account);
    });
    const adapter = createNessieAdapter({
      env: LIVE_ENV,
      fetchImpl,
      now: () => new Date("2026-10-24T00:00:00.000Z"),
    });
    const [snapshot] = await adapter.listAccounts();
    expect(snapshot).toMatchObject({ balanceCents: 180_000, provenance: "live" });
    expect(urls[0]).toContain("key=");
    expect(urls[0]).not.toContain("/enterprise");
    const rows = await adapter.readFinancialAccounts("alex");
    expect(rows[0]?.observation.origin).toBe("nessie_sandbox");
    expect(rows[0]?.executionEnabled).toBe(false);
    expect(rows[0]?.balanceCents).toBe(180_000);
    const activity = await adapter.readActivity({
      personaId: "alex",
      accountId: "alex-checking",
      providerAccountId: "11111111-1111-4111-8111-111111111111",
      accountKind: "checking",
    });
    expect(activity.provenance).toBe("live");
    const expense = activity.transactions.find((row) => row.kind === "expense");
    expect(expense?.legs[0]?.amountCents).toBe(-1_200);
    const income = activity.transactions.find((row) => row.kind === "income");
    expect(income?.legs[0]?.amountCents).toBe(2_000);
  });

  it("retries a read once and does not retry a lost transfer", async () => {
    let reads = 0;
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        throw new DOMException("timeout", "TimeoutError");
      }
      if (path.endsWith("/transfers")) return json([]);
      reads += 1;
      if (reads === 1) return new Response("busy", { status: 503 });
      return json([account]);
    });
    const adapter = createNessieAdapter({
      env: LIVE_ENV,
      fetchImpl,
      now: () => new Date("2026-10-24T00:00:00.000Z"),
    });
    const listed = await adapter.listAccounts();
    expect(listed[0]?.provenance).toBe("live");
    expect(reads).toBe(2);
    const postsBefore = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;
    const result = await adapter.transfer({
      fromProviderAccountId: "11111111-1111-4111-8111-111111111111",
      toProviderAccountId: "77777777-7777-4777-8777-777777777777",
      amountCents: cents(1_800),
      idempotencyKey: "idem-key-123456",
      description: "Sandbox transfer",
    });
    const postsAfter = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;
    expect(postsAfter - postsBefore).toBe(1);
    expect(result).toMatchObject({ status: "unknown", provenance: "live" });
    expect(result.fallbackReason).not.toContain(KEY);
  });

  it("falls back to fixture accounts and keeps the key out of the log", async () => {
    const lines: string[] = [];
    const fetchImpl = vi.fn(async () => {
      throw new DOMException("timeout", "TimeoutError");
    });
    const adapter = createNessieAdapter({
      env: LIVE_ENV,
      fetchImpl,
      log: (line) => lines.push(line),
      createSignal: () => AbortSignal.abort(new DOMException("timeout", "TimeoutError")),
    });
    const listed = await adapter.listAccounts();
    expect(listed[0]?.provenance).toBe("fixture");
    expect(lines.join("\n")).not.toContain(KEY);
    expect(lines.join("\n")).toContain("using fixture");
  });

  it("reuses a recorded transfer instead of posting a second time", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") return json({ unexpected: true });
      if (path.endsWith("/transfers")) return json([transfer]);
      return json(account);
    });
    const adapter = createNessieAdapter({
      env: LIVE_ENV,
      fetchImpl,
      now: () => new Date("2026-10-24T00:00:00.000Z"),
    });
    const result = await adapter.transfer({
      fromProviderAccountId: "11111111-1111-4111-8111-111111111111",
      toProviderAccountId: "77777777-7777-4777-8777-777777777777",
      amountCents: cents(1_800),
      idempotencyKey: "idem-key-123456",
      description: "Sandbox transfer",
    });
    expect(result.status).toBe("posted");
    expect(result.provenance).toBe("live");
    expect(result.providerReference).toBe("66666666-6666-4666-8666-666666666666");
    expect(fetchImpl.mock.calls.some((call) => call[1]?.method === "POST")).toBe(false);
  });
});

describe("empty sandbox", () => {
  it("reports degraded and does not treat an empty list as balances", async () => {
    const fetchImpl = vi.fn(async () => json([]));
    const adapter = createNessieAdapter({
      env: { NESSIE_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
    });
    const health = await adapter.healthCheck();
    expect(health).toMatchObject({
      status: "degraded",
      liveCallVerified: false,
      fallbackReason: EMPTY_SANDBOX_REASON,
    });
    const calls = fetchImpl.mock.calls.length;
    const listed = await adapter.listAccounts();
    expect(listed.every((row) => row.provenance === "fixture")).toBe(true);
    expect(listed[0]?.fallbackReason).toBe(EMPTY_SANDBOX_REASON);
    expect(fetchImpl.mock.calls.length).toBe(calls);
  });
});

describe("seed", () => {
  it("creates a missing persona and does not print the key", async () => {
    const bodies: unknown[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toContain(KEY);
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST" && path === "/customers") {
        const body = JSON.parse(String(init.body)) as { first_name: string; last_name: string };
        bodies.push(body);
        return json({
          _id: `customer-${body.first_name}`,
          first_name: body.first_name,
          last_name: body.last_name,
        });
      }
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { nickname: string };
        return json({
          ...account,
          _id: `id-${body.nickname}`,
          nickname: body.nickname,
          type: "Checking",
        });
      }
      if (path === "/customers") return json([]);
      return json([]);
    });
    const store = memoryNessieSeedStore();
    const report = await seedNessieSandbox(
      { NESSIE_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
      store,
    );
    expect(JSON.stringify(report)).not.toContain(KEY);
    expect(report.personas.map((persona) => persona.personaId)).toEqual(["alex", "jordan"]);
    expect(bodies[0]).toMatchObject({ first_name: "Alex", last_name: "Morgan" });
    const posts = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;
    expect(posts).toBeGreaterThan(0);

    fetchImpl.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") return json({ unexpected: true });
      if (path === "/customers") return json([]);
      if (path.endsWith("/accounts")) return json([]);
      if (path.startsWith("/accounts/")) {
        const id = decodeURIComponent(path.slice("/accounts/".length));
        return json({
          ...account,
          _id: id,
          nickname: id.includes("savings") ? "Alex savings" : "Alex checking",
          type: id.includes("savings") ? "Savings" : "Checking",
          customer_id: "customer-Alex",
        });
      }
      const customerId = decodeURIComponent(path.split("/")[2] ?? "");
      const first = customerId.toLowerCase().includes("ishayu") ? "Ishayu" : "Alex";
      return json({
        _id: customerId,
        first_name: first,
        last_name: first === "Alex" ? "Morgan" : "Demo",
      });
    });
    const again = await seedNessieSandbox(
      { NESSIE_API_KEY: KEY, LIQUIDITY_PROVIDER_MODE: "live" },
      fetchImpl,
      store,
    );
    const postsAfter = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;
    expect(postsAfter).toBe(posts);
    expect(again.personas[0]?.customerId).toBe(report.personas[0]?.customerId);
    expect(JSON.stringify(store.current())).not.toContain(KEY);
  });

  it("unwraps objectCreated and does not create the personas again", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST" && path === "/customers") {
        const body = JSON.parse(String(init.body)) as { first_name: string; last_name: string };
        return json({
          code: 201,
          message: "Customer created",
          objectCreated: {
            _id: `customer-${body.first_name}`,
            first_name: body.first_name,
            last_name: body.last_name,
          },
        });
      }
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { nickname: string; type: string };
        return json({
          code: 201,
          message: "Account created",
          objectCreated: {
            ...account,
            _id: `id-${body.nickname}`,
            nickname: body.nickname,
            type: body.type,
          },
        });
      }
      if (path === "/customers") return json([]);
      return json([]);
    });
    const store = memoryNessieSeedStore();
    const report = await seedNessieSandbox(LIVE_ENV, fetchImpl, store);
    expect(report.personas[0]).toMatchObject({
      personaId: "alex",
      customerId: "customer-Alex",
      createdCustomer: true,
    });
    expect(report.personas[0]?.accounts.map((row) => row.providerAccountId)).toEqual([
      "id-Alex checking",
      "id-Alex savings",
    ]);
    expect(report.personas[1]?.customerId).toBe("customer-Ishayu");
    const posts = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;

    fetchImpl.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") return json({ unexpected: true });
      if (path === "/customers") return json([]);
      if (path.endsWith("/accounts")) return json([]);
      if (path.startsWith("/accounts/")) {
        const id = decodeURIComponent(path.slice("/accounts/".length));
        return json({
          ...account,
          _id: id,
          nickname: id.includes("savings") ? "Alex savings" : "Alex checking",
          type: id.includes("savings") ? "Savings" : "Checking",
          customer_id: "customer-Alex",
        });
      }
      const customerId = decodeURIComponent(path.split("/")[2] ?? "");
      const first = customerId.toLowerCase().includes("ishayu") ? "Ishayu" : "Alex";
      return json({
        _id: customerId,
        first_name: first,
        last_name: first === "Alex" ? "Morgan" : "Demo",
      });
    });
    const again = await seedNessieSandbox(LIVE_ENV, fetchImpl, store);
    const postsAfter = fetchImpl.mock.calls.filter((call) => call[1]?.method === "POST").length;
    expect(postsAfter).toBe(posts);
    expect(again.personas[0]?.customerId).toBe("customer-Alex");
    expect(again.personas[0]?.createdCustomer).toBe(false);
    expect(JSON.stringify(again)).not.toContain(KEY);
  });
});

/**
 * @param body - JSON value.
 * @returns A 200 JSON response.
 * Side effects: none.
 */
function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
