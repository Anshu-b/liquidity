/**
 * @module
 * Nessie sandbox adapter. Reads are retried once. A transfer is not retried
 * when the response is lost, and a fixture transfer is never `posted`.
 */
import type {
  NessieAccountSnapshot,
  NessieAdapter,
  NessieTransferRequest,
  NessieTransferResult,
  ProviderCapabilities,
  ProviderHealth,
  Transaction,
} from "@/lib/contracts";
import { nessieTransferRequestSchema, nessieTransferResultSchema } from "@/lib/contracts";
import type { FinancialAccount, ResponseProvenance } from "@/lib/contracts";
import { ProviderHttpError, ProviderNotFoundError } from "@/lib/providers/errors";
import { logFixtureFallback, requestJson } from "@/lib/providers/http";
import { selectProviderMode } from "@/lib/providers/mode";
import type { AdapterOptions } from "@/lib/providers/options";
import { resolveLog } from "@/lib/providers/options";
import { NESSIE_TIMEOUT_MS, nessieUrl, readNessieConfig } from "@/lib/providers/nessie/config";
import {
  FIXTURE_DEPOSIT,
  FIXTURE_PURCHASE,
  findFixtureAccount,
  fixtureSnapshots,
} from "@/lib/providers/nessie/fixture";
import {
  nessieAccountSchema,
  nessieDepositSchema,
  nessiePurchaseSchema,
  nessieTransferSchema,
  parseArray,
} from "@/lib/providers/nessie/inbound";
import type { NessieTransfer } from "@/lib/providers/nessie/inbound";
import {
  contractIdFromProvider,
  toAccountSnapshot,
  toDepositTransaction,
  toFinancialAccount,
  toPurchaseTransaction,
} from "@/lib/providers/nessie/map";
import type { NessieAccountBinding } from "@/lib/providers/nessie/map";
import { centsToDollars } from "@/lib/providers/nessie/money";

/** Purchases and deposits already converted to contract transactions. */
export interface NessieActivity {
  provenance: ResponseProvenance;
  fallbackReason?: string;
  transactions: Transaction[];
}

/** Nessie adapter plus the read models Agent E maps into the workspace. */
export interface LiquidityNessieAdapter extends NessieAdapter {
  /**
   * Lists purchases and deposits for one bound account.
   * Cancelled rows are omitted. Money is integer cents on the returned transactions.
   */
  readActivity(binding: NessieAccountBinding): Promise<NessieActivity>;
  /**
   * Maps sandbox or fixture accounts into contract accounts.
   * Live rows are stamped with `personaId` and `executionEnabled: false`.
   */
  readFinancialAccounts(personaId: string): Promise<FinancialAccount[]>;
}

const PURPOSE = "Reads sandbox accounts. A lost transfer response is not marked posted.";

/**
 * Builds the sandbox adapter.
 *
 * @param options - Environment, fetch, and clock. Omit them to use the process environment.
 * @returns An adapter. Fixture mode does not call the network.
 * Side effects: none until a method is called.
 */
export function createNessieAdapter(options: AdapterOptions = {}): LiquidityNessieAdapter {
  const env = options.env ?? process.env;
  const config = readNessieConfig(env);
  const selection = selectProviderMode(env, config.apiKey);
  const log = resolveLog(options);
  const now = options.now ?? (() => new Date());
  let healthCache: ProviderHealth | null = null;

  const live = selection.mode === "live" && config.apiKey !== null;
  const apiKey = config.apiKey;

  function stamp(): string {
    return now().toISOString();
  }

  function fixtureReason(): string {
    return selection.reason ?? "fixture mode";
  }

  async function liveJson(path: string, init?: RequestInit, retryNetwork = true): Promise<unknown> {
    if (!apiKey) throw new ProviderHttpError("nessie", null, false, "network");
    const response = await requestJson({
      provider: "nessie",
      url: nessieUrl(config.baseUrl, path, apiKey),
      init,
      attemptTimeoutMs: NESSIE_TIMEOUT_MS,
      totalBudgetMs: options.totalBudgetMs,
      retryNetwork,
      retryStatuses: retryNetwork ? [429, 502, 503] : [],
      fetchImpl: options.fetchImpl,
      createSignal: options.createSignal,
    });
    return response.body;
  }

  function snapshotsFromBody(body: unknown, provenance: ResponseProvenance, reason?: string) {
    return parseArray(nessieAccountSchema, body).map((account) =>
      toAccountSnapshot(account, stamp(), provenance, reason),
    );
  }

  const adapter: LiquidityNessieAdapter = {
    getCapabilities(): ProviderCapabilities {
      return {
        provider: "nessie",
        operations: [
          "listAccounts",
          "getAccount",
          "transfer",
          "readActivity",
          "readFinancialAccounts",
        ],
        enabled: live,
      };
    },

    async healthCheck(): Promise<ProviderHealth> {
      if (healthCache) return healthCache;
      if (!live || !apiKey) {
        healthCache = baseHealth("not_configured", false, "fixture", fixtureReason());
        return healthCache;
      }
      try {
        const path = config.testCustomerId
          ? `/customers/${encodeURIComponent(config.testCustomerId)}`
          : "/customers";
        const body = await liveJson(path);
        const proved = config.testCustomerId
          ? nessieAccountCustomer(body)
          : Array.isArray(body) && body.length > 0;
        healthCache = proved
          ? baseHealth("connected", true, "live", undefined, stamp())
          : baseHealth(
              "degraded",
              false,
              "live",
              "The customer probe returned no rows, so the key was not proven.",
            );
      } catch (error) {
        healthCache = baseHealth("failed", false, "live", failureReason(error));
      }
      return healthCache;
    },

    async listAccounts(): Promise<NessieAccountSnapshot[]> {
      if (!live) return fixtureSnapshots(stamp(), fixtureReason());
      try {
        const path = config.testCustomerId
          ? `/customers/${encodeURIComponent(config.testCustomerId)}/accounts`
          : "/accounts";
        return snapshotsFromBody(await liveJson(path), "live");
      } catch (error) {
        const reason = failureReason(error);
        logFixtureFallback("nessie", "listAccounts", reason, log);
        return fixtureSnapshots(stamp(), reason);
      }
    },

    async getAccount(providerAccountId: string): Promise<NessieAccountSnapshot> {
      const fixture = findFixtureAccount(providerAccountId);
      if (!live) {
        if (!fixture) {
          throw new ProviderNotFoundError("nessie", "No fixture account has that id.");
        }
        return toAccountSnapshot(fixture.account, stamp(), "fixture", fixtureReason());
      }
      try {
        const body = nessieAccountSchema.parse(
          await liveJson(`/accounts/${encodeURIComponent(providerAccountId)}`),
        );
        return toAccountSnapshot(body, stamp(), "live");
      } catch (error) {
        if (error instanceof ProviderHttpError && error.status === 404) {
          throw new ProviderNotFoundError("nessie", "Nessie did not return that account.");
        }
        if (fixture) {
          const reason = failureReason(error);
          logFixtureFallback("nessie", "getAccount", reason, log);
          return toAccountSnapshot(fixture.account, stamp(), "fixture", reason);
        }
        throw error;
      }
    },

    async transfer(request: NessieTransferRequest): Promise<NessieTransferResult> {
      const parsed = nessieTransferRequestSchema.parse(request);
      if (!live) {
        return nessieTransferResultSchema.parse({
          status: "failed",
          provenance: "fixture",
          fallbackReason: "Fixture mode does not post a sandbox transfer.",
        });
      }
      const description = withIdempotency(parsed.description, parsed.idempotencyKey);
      try {
        const existing = await findTransfer(parsed.fromProviderAccountId, parsed.idempotencyKey);
        if (existing) return finishTransfer(existing, parsed);
      } catch {
        return nessieTransferResultSchema.parse({
          status: "unknown",
          provenance: "live",
          fallbackReason: "Existing transfers could not be read, so no new transfer was sent.",
        });
      }
      let body: unknown;
      try {
        body = await liveJson(
          `/accounts/${encodeURIComponent(parsed.fromProviderAccountId)}/transfers`,
          {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({
              medium: "balance",
              payee_id: parsed.toProviderAccountId,
              amount: centsToDollars(parsed.amountCents),
              transaction_date: stamp().slice(0, 10),
              description,
            }),
          },
          false,
        );
      } catch (error) {
        const lost =
          error instanceof ProviderHttpError &&
          (error.kind === "timeout" ||
            error.kind === "network" ||
            (error.status !== null && error.status >= 500));
        return nessieTransferResultSchema.parse({
          status: lost ? "unknown" : "failed",
          provenance: "live",
          fallbackReason: lost
            ? "Transfer response was lost. The write was not retried."
            : failureReason(error),
        });
      }
      const parsedBody = nessieTransferSchema.safeParse(body);
      if (!parsedBody.success) {
        return nessieTransferResultSchema.parse({
          status: "unknown",
          provenance: "live",
          fallbackReason:
            "Nessie accepted a transfer and the body did not match the expected shape.",
        });
      }
      return finishTransfer(parsedBody.data, parsed);
    },

    async readActivity(binding: NessieAccountBinding): Promise<NessieActivity> {
      const observedAt = stamp();
      if (!live) return fixtureActivity(binding, observedAt, fixtureReason());
      try {
        const account = encodeURIComponent(binding.providerAccountId);
        const [purchasesBody, depositsBody] = await Promise.all([
          liveJson(`/accounts/${account}/purchases`),
          liveJson(`/accounts/${account}/deposits`),
        ]);
        const purchases = parseArray(nessiePurchaseSchema, purchasesBody).flatMap((row) => {
          const transaction = toPurchaseTransaction(row, binding, observedAt, "live");
          return transaction ? [transaction] : [];
        });
        const deposits = parseArray(nessieDepositSchema, depositsBody).flatMap((row) => {
          const transaction = toDepositTransaction(row, binding, observedAt, "live");
          return transaction ? [transaction] : [];
        });
        return { provenance: "live", transactions: [...deposits, ...purchases] };
      } catch (error) {
        const reason = failureReason(error);
        logFixtureFallback("nessie", "readActivity", reason, log);
        return fixtureActivity(binding, observedAt, reason);
      }
    },

    async readFinancialAccounts(personaId: string): Promise<FinancialAccount[]> {
      const observedAt = stamp();
      if (!live) {
        const persona = personaId === "alex" || personaId === "jordan" ? personaId : undefined;
        return fixtureSnapshots(observedAt, fixtureReason(), persona).map((snapshot) => {
          const row = findFixtureAccount(snapshot.providerAccountId);
          if (!row) throw new ProviderNotFoundError("nessie", "Fixture catalog is incomplete.");
          return toFinancialAccount(
            row.account,
            row.personaId,
            row.providerAccountId,
            observedAt,
            "fixture",
          );
        });
      }
      try {
        const path = config.testCustomerId
          ? `/customers/${encodeURIComponent(config.testCustomerId)}/accounts`
          : "/accounts";
        return parseArray(nessieAccountSchema, await liveJson(path)).map((account) =>
          toFinancialAccount(
            account,
            personaId,
            contractIdFromProvider("nessie", account._id),
            observedAt,
            "live",
          ),
        );
      } catch (error) {
        const reason = failureReason(error);
        logFixtureFallback("nessie", "readFinancialAccounts", reason, log);
        const persona = personaId === "alex" || personaId === "jordan" ? personaId : undefined;
        return fixtureSnapshots(observedAt, reason, persona).flatMap((snapshot) => {
          const row = findFixtureAccount(snapshot.providerAccountId);
          return row
            ? [
                toFinancialAccount(
                  row.account,
                  row.personaId,
                  row.providerAccountId,
                  observedAt,
                  "fixture",
                ),
              ]
            : [];
        });
      }
    },
  };

  return adapter;

  async function findTransfer(
    fromId: string,
    idempotencyKey: string,
  ): Promise<NessieTransfer | null> {
    const body = await liveJson(`/accounts/${encodeURIComponent(fromId)}/transfers`);
    const marker = `[${idempotencyKey}]`;
    return (
      parseArray(nessieTransferSchema, body).find((row) =>
        (row.description ?? "").includes(marker),
      ) ?? null
    );
  }

  async function finishTransfer(
    transfer: NessieTransfer,
    request: NessieTransferRequest,
  ): Promise<NessieTransferResult> {
    const classified = classifyStatus(transfer.status);
    if (classified === "failed") {
      return nessieTransferResultSchema.parse({
        status: "failed",
        providerReference: transfer._id,
        provenance: "live",
      });
    }
    try {
      const readBack = snapshotsFromBody(
        [
          nessieAccountSchema.parse(
            await liveJson(`/accounts/${encodeURIComponent(request.fromProviderAccountId)}`),
          ),
          nessieAccountSchema.parse(
            await liveJson(`/accounts/${encodeURIComponent(request.toProviderAccountId)}`),
          ),
        ],
        "live",
      );
      return nessieTransferResultSchema.parse({
        status: classified === "posted" ? "posted" : "pending",
        providerReference: transfer._id,
        readBack,
        provenance: "live",
        ...(classified === "posted"
          ? {}
          : { fallbackReason: "Nessie has not marked the transfer completed." }),
      });
    } catch {
      return nessieTransferResultSchema.parse({
        status: "pending",
        providerReference: transfer._id,
        provenance: "live",
        fallbackReason: "The transfer id came back, and the balance read did not.",
      });
    }
  }
}

/**
 * @param status - Connection status.
 * @param verified - True only after a parsed live probe.
 * @param provenance - `fixture` when no sponsor call was made.
 * @param fallbackReason - Safe explanation.
 * @returns Health for the workspace status row.
 * Side effects: none.
 */
function baseHealth(
  status: ProviderHealth["status"],
  verified: boolean,
  provenance: ResponseProvenance,
  fallbackReason?: string,
  observedAt?: string,
): ProviderHealth {
  return {
    name: "nessie",
    status,
    purpose: PURPOSE,
    liveCallVerified: verified,
    provenance,
    ...(verified && observedAt ? { lastVerifiedAt: observedAt } : {}),
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

/**
 * @param body - JSON from `GET /customers/{id}`.
 * @returns True when the body looks like one customer rather than an error page.
 * Side effects: none.
 */
function nessieAccountCustomer(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return false;
  return "_id" in body && typeof body._id === "string" && body._id.length > 0;
}

/**
 * @param error - Failure from HTTP or Zod.
 * @returns A short reason with no URL and no credential.
 * Side effects: none.
 */
function failureReason(error: unknown): string {
  if (error instanceof ProviderHttpError) return error.message;
  if (error instanceof Error) return "Nessie response did not match the expected JSON shape.";
  return "Nessie request failed.";
}

/**
 * @param description - Caller description.
 * @param idempotencyKey - Key stored in the provider description so a retry can find it.
 * @returns The description plus a bracketed key, truncated for the sandbox.
 * Side effects: none.
 */
function withIdempotency(description: string, idempotencyKey: string): string {
  const marker = `[${idempotencyKey}]`;
  if (description.includes(marker)) return description.slice(0, 240);
  return `${description.slice(0, 160)} ${marker}`.trim();
}

/**
 * @param status - Nessie transfer status.
 * @returns `posted` only for `completed` or `executed`.
 * Side effects: none.
 */
function classifyStatus(status: string): "posted" | "pending" | "failed" {
  const value = status.toLowerCase();
  if (value === "completed" || value === "executed") return "posted";
  if (value === "cancelled") return "failed";
  return "pending";
}

/**
 * @param binding - Account the fixture movements post to.
 * @param observedAt - ISO timestamp.
 * @param reason - Why the fixture was used.
 * @returns The recorded purchase and deposit, or an empty list for an unknown account.
 * Side effects: none.
 */
function fixtureActivity(
  binding: NessieAccountBinding,
  observedAt: string,
  reason: string,
): NessieActivity {
  const known = findFixtureAccount(binding.providerAccountId);
  if (!known || known.account.type === "Savings") {
    return {
      provenance: "fixture",
      fallbackReason: known ? "Fixture savings has no recorded movements." : reason,
      transactions: [],
    };
  }
  const purchase = toPurchaseTransaction(FIXTURE_PURCHASE, binding, observedAt, "fixture");
  const deposit = toDepositTransaction(FIXTURE_DEPOSIT, binding, observedAt, "fixture");
  return {
    provenance: "fixture",
    fallbackReason: reason,
    transactions: [deposit, purchase].flatMap((row) => (row ? [row] : [])),
  };
}
