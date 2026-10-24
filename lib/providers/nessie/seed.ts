/**
 * @module
 * Creates Alex and Jordan in the Nessie sandbox.
 *
 * Run with `pnpm nessie:seed` after `NESSIE_API_KEY` is set in the environment.
 * The script prints customer and account ids. It does not print the key.
 * Unit tests do not execute it. A missing key exits 1.
 */
import { pathToFileURL } from "node:url";
import { ProviderHttpError } from "@/lib/providers/errors";
import { requestJson } from "@/lib/providers/http";
import { redactSecrets } from "@/lib/providers/redact";
import { NESSIE_TIMEOUT_MS, nessieUrl, readNessieConfig } from "@/lib/providers/nessie/config";
import type { FetchLike } from "@/lib/providers/options";
import {
  nessieAccountSchema,
  nessieCustomerSchema,
  parseArray,
} from "@/lib/providers/nessie/inbound";

/** One sandbox account the seed creates when the nickname is absent. */
export interface SeedAccount {
  kind: "Checking" | "Savings";
  nickname: string;
  /** Opening balance in dollars, matching the published scenario. */
  balanceDollars: number;
  accountNumber: string;
}

/** One fictional persona written into the sandbox. */
export interface SeedPersona {
  personaId: "alex" | "jordan";
  firstName: string;
  lastName: string;
  accounts: readonly SeedAccount[];
}

/** Ids the script prints. Copy them into `.env.local`. Do not commit them. */
export interface SeedReport {
  personas: {
    personaId: "alex" | "jordan";
    customerId: string;
    createdCustomer: boolean;
    accounts: { nickname: string; providerAccountId: string; created: boolean }[];
  }[];
}

/** Alex and Jordan opening balances from the plan, in dollars. */
export const NESSIE_SEED_PERSONAS: readonly SeedPersona[] = [
  {
    personaId: "alex",
    firstName: "Alex",
    lastName: "Morgan",
    accounts: [
      {
        kind: "Checking",
        nickname: "Alex checking",
        balanceDollars: 1_800,
        accountNumber: "9990000000001801",
      },
      {
        kind: "Savings",
        nickname: "Alex savings",
        balanceDollars: 6_000,
        accountNumber: "9990000000001802",
      },
    ],
  },
  {
    personaId: "jordan",
    firstName: "Jordan",
    lastName: "Lee",
    accounts: [
      {
        kind: "Checking",
        nickname: "Jordan checking",
        balanceDollars: 4_000,
        accountNumber: "9990000000004001",
      },
      {
        kind: "Savings",
        nickname: "Jordan savings",
        balanceDollars: 8_000,
        accountNumber: "9990000000004002",
      },
    ],
  },
];

const FIXTURE_ADDRESS = {
  street_number: "100",
  street_name: "Scenario",
  city: "Berkeley",
  state: "CA",
  zip: "94704",
};

/**
 * Creates missing sandbox customers and accounts.
 *
 * @param env - Environment that holds `NESSIE_API_KEY`. Defaults to `process.env`.
 * @param fetchImpl - Fetch implementation. Tests pass a stub.
 * @returns The ids that were found or created.
 * @throws If the key is missing, or if a list call fails. A failed list does not create a duplicate.
 * Side effects: sandbox POST requests when a persona or nickname is absent.
 */
export async function seedNessieSandbox(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<SeedReport> {
  const config = readNessieConfig(env);
  if (!config.apiKey) {
    throw new Error("NESSIE_API_KEY is missing. The seed does not run without it.");
  }
  const apiKey = config.apiKey;

  async function call(path: string, init?: RequestInit): Promise<unknown> {
    const response = await requestJson({
      provider: "nessie",
      url: nessieUrl(config.baseUrl, path, apiKey),
      init,
      attemptTimeoutMs: NESSIE_TIMEOUT_MS,
      retryNetwork: init?.method === undefined || init.method === "GET",
      retryStatuses: init?.method === "POST" ? [] : [429, 502, 503],
      fetchImpl,
    });
    return response.body;
  }

  const customers = parseArray(nessieCustomerSchema, await call("/customers"));
  const personas: SeedReport["personas"] = [];

  for (const persona of NESSIE_SEED_PERSONAS) {
    const found = customers.find(
      (customer) =>
        customer.first_name === persona.firstName && customer.last_name === persona.lastName,
    );
    let customerId = found?._id;
    let createdCustomer = false;
    if (!customerId) {
      const created = nessieCustomerSchema.parse(
        await call("/customers", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            first_name: persona.firstName,
            last_name: persona.lastName,
            address: FIXTURE_ADDRESS,
          }),
        }),
      );
      customerId = created._id;
      createdCustomer = true;
    }
    const accounts = parseArray(
      nessieAccountSchema,
      await call(`/customers/${encodeURIComponent(customerId)}/accounts`),
    );
    const seeded = [];
    for (const account of persona.accounts) {
      const existing = accounts.find((row) => row.nickname === account.nickname);
      if (existing) {
        seeded.push({
          nickname: account.nickname,
          providerAccountId: existing._id,
          created: false,
        });
        continue;
      }
      const created = nessieAccountSchema.parse(
        await call(`/customers/${encodeURIComponent(customerId)}/accounts`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            type: account.kind,
            nickname: account.nickname,
            rewards: 0,
            balance: account.balanceDollars,
            account_number: account.accountNumber,
          }),
        }),
      );
      seeded.push({ nickname: account.nickname, providerAccountId: created._id, created: true });
    }
    personas.push({ personaId: persona.personaId, customerId, createdCustomer, accounts: seeded });
  }

  return { personas };
}

/**
 * @param error - A seed failure.
 * @returns A line that is safe to print.
 * Side effects: none.
 */
function safeMessage(error: unknown): string {
  if (error instanceof ProviderHttpError) return error.message;
  if (error instanceof Error) return redactSecrets(error.message);
  return "Nessie seed failed.";
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  seedNessieSandbox()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((error: unknown) => {
      console.error(safeMessage(error));
      process.exitCode = 1;
    });
}
