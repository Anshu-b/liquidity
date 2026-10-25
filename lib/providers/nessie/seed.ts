/**
 * @module
 * Creates Alex and Jordan in the Nessie sandbox.
 *
 * Run with `pnpm nessie:seed` after `NESSIE_API_KEY` is set in the environment.
 * The script prints customer and account ids. It does not print the key.
 * Unit tests do not execute it. A missing key exits 1.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ProviderHttpError } from "@/lib/providers/errors";
import { requestJson } from "@/lib/providers/http";
import { readCredential } from "@/lib/providers/mode";
import { redactSecrets } from "@/lib/providers/redact";
import { NESSIE_TIMEOUT_MS, nessieUrl, readNessieConfig } from "@/lib/providers/nessie/config";
import {
  NESSIE_SEED_IDS_FILENAME,
  formatSeedEnvLines,
  parseNessieSeedFile,
} from "@/lib/providers/nessie/ids";
import type { NessieSeedFile } from "@/lib/providers/nessie/ids";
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

/**
 * Where seed ids are remembered. The collection routes return `[]` for a real
 * key, so a second run cannot find Alex by listing customers.
 */
export interface NessieSeedStore {
  /** @returns The last saved ids, or null when this store has none. */
  read(): Promise<NessieSeedFile | null>;
  /**
   * @param file - Ids to keep for the next run. Must not contain the API key.
   * Side effects: defined by the store.
   */
  write(file: NessieSeedFile): Promise<void>;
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
    firstName: "Ishayu",
    lastName: "Demo",
    accounts: [
      {
        kind: "Checking",
        nickname: "Ishayu checking",
        balanceDollars: 4_000,
        accountNumber: "9990000000004001",
      },
      {
        kind: "Savings",
        nickname: "Ishayu savings",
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
 * @param store - Remembers ids. The CLI passes a file store. Tests pass an in-memory store.
 *   Omit it and each call POSTs, because an empty customer list cannot prove who already exists.
 * @returns The ids that were found or created.
 * @throws If the key is missing, or if a read of a stored id fails for a reason other than 404.
 *   A failed read does not create a duplicate.
 * Side effects: sandbox POST requests when a stored id is missing, and `store.write` after each persona.
 */
export async function seedNessieSandbox(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  store: NessieSeedStore | null = null,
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

  const previous = (await store?.read()) ?? null;
  const customers = parseArray(nessieCustomerSchema, await call("/customers"));
  const personas: SeedReport["personas"] = [];

  for (const persona of NESSIE_SEED_PERSONAS) {
    const storedPersona = previous?.personas.find((row) => row.personaId === persona.personaId);
    let customerId = storedPersona?.customerId;
    let createdCustomer = false;
    if (customerId) {
      const existing = await readCustomer(customerId);
      if (!existing || !samePerson(existing, persona)) customerId = undefined;
    }
    if (!customerId) {
      const found = customers.find(
        (customer) =>
          customer.first_name === persona.firstName && customer.last_name === persona.lastName,
      );
      customerId = found?._id;
    }
    if (!customerId) {
      const created = nessieCustomerSchema.parse(
        unwrapCreated(
          await call("/customers", {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({
              first_name: persona.firstName,
              last_name: persona.lastName,
              address: FIXTURE_ADDRESS,
            }),
          }),
        ),
      );
      customerId = created._id;
      createdCustomer = true;
    }
    const listed = parseArray(
      nessieAccountSchema,
      await call(`/customers/${encodeURIComponent(customerId)}/accounts`),
    );
    const seeded = [];
    for (const account of persona.accounts) {
      const storedId = storedPersona?.accounts.find(
        (row) => row.nickname === account.nickname,
      )?.providerAccountId;
      const fromId = storedId ? await readAccount(storedId) : null;
      const existing = fromId ?? listed.find((row) => row.nickname === account.nickname) ?? null;
      if (existing) {
        seeded.push({
          nickname: account.nickname,
          providerAccountId: existing._id,
          created: false,
        });
        continue;
      }
      const created = nessieAccountSchema.parse(
        unwrapCreated(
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
        ),
      );
      seeded.push({ nickname: account.nickname, providerAccountId: created._id, created: true });
    }
    personas.push({ personaId: persona.personaId, customerId, createdCustomer, accounts: seeded });
    await store?.write({ personas });
  }

  return { personas };

  async function readCustomer(id: string) {
    try {
      return nessieCustomerSchema.parse(await call(`/customers/${encodeURIComponent(id)}`));
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async function readAccount(id: string) {
    try {
      return nessieAccountSchema.parse(await call(`/accounts/${encodeURIComponent(id)}`));
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }
}

/**
 * Remembers ids in memory. Tests use this so a run does not write the repo file.
 *
 * @param initial - Ids from a previous run.
 * @returns A store whose `current` method shows the last write.
 * Side effects: none until `write` is called.
 */
export function memoryNessieSeedStore(initial: NessieSeedFile | null = null): NessieSeedStore & {
  current(): NessieSeedFile | null;
} {
  let value = initial;
  return {
    async read() {
      return value;
    },
    async write(file) {
      value = file;
    },
    current() {
      return value;
    },
  };
}

/**
 * Remembers ids in a JSON file. The file must stay gitignored.
 *
 * @param path - Destination. The CLI uses `.nessie-sandbox.json`.
 * @returns A store. A missing file reads as null. An invalid file throws.
 * Side effects: reads and writes that path. The API key is not written.
 */
export function fileNessieSeedStore(path: string): NessieSeedStore {
  return {
    async read() {
      try {
        const parsed = parseNessieSeedFile(JSON.parse(readFileSync(path, "utf8")));
        if (!parsed) throw new Error("Nessie seed file does not contain customer ids.");
        return parsed;
      } catch (error) {
        if (isEnoent(error)) return null;
        throw error;
      }
    },
    async write(file) {
      const safe = parseNessieSeedFile(file);
      if (!safe) throw new Error("Nessie seed file does not contain customer ids.");
      writeFileSync(path, `${JSON.stringify(safe, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    },
  };
}

/**
 * Live creates return `{ code, message, objectCreated }`. A bare object is the older shape.
 *
 * @param body - POST response JSON.
 * @returns `objectCreated` when it is an object, otherwise the body unchanged.
 *   A missing `_id` still fails the caller schema. This does not invent an id.
 * Side effects: none.
 */
function unwrapCreated(body: unknown): unknown {
  if (!body || typeof body !== "object" || !("objectCreated" in body)) return body;
  const created = (body as { objectCreated?: unknown }).objectCreated;
  if (!created || typeof created !== "object") return body;
  return created;
}

/**
 * @param customer - Customer row from the sandbox.
 * @param persona - Expected name.
 * @returns False when the row names a different person. Missing names still match a stored id.
 * Side effects: none.
 */
function samePerson(
  customer: { first_name?: string; last_name?: string },
  persona: SeedPersona,
): boolean {
  if (!customer.first_name && !customer.last_name) return true;
  return customer.first_name === persona.firstName && customer.last_name === persona.lastName;
}

/**
 * @param error - A failed read.
 * @returns True when the stored id is gone.
 * Side effects: none.
 */
function isNotFound(error: unknown): boolean {
  return error instanceof ProviderHttpError && error.status === 404;
}

/**
 * @param error - A filesystem error.
 * @returns True for a missing file.
 * Side effects: none.
 */
function isEnoent(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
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
  const idsPath = readCredential(process.env, "NESSIE_SEED_IDS_FILE") ?? NESSIE_SEED_IDS_FILENAME;
  seedNessieSandbox(process.env, (input, init) => fetch(input, init), fileNessieSeedStore(idsPath))
    .then((report) => {
      const file: NessieSeedFile = {
        personas: report.personas.map((persona) => ({
          personaId: persona.personaId,
          customerId: persona.customerId,
          accounts: persona.accounts.map((account) => ({
            nickname: account.nickname,
            providerAccountId: account.providerAccountId,
          })),
        })),
      };
      console.log(JSON.stringify(report, null, 2));
      console.log(formatSeedEnvLines(file));
      console.log(`Wrote ${idsPath}`);
    })
    .catch((error: unknown) => {
      console.error(safeMessage(error));
      process.exitCode = 1;
    });
}
