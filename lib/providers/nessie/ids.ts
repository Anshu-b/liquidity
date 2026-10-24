/**
 * @module
 * Sandbox ids for Alex and Jordan.
 *
 * `GET /customers` and `GET /accounts` return `[]` for a real key and a fake
 * key, so the collection cannot prove the credential or find a persona. Reads
 * use these ids, which `pnpm nessie:seed` prints and can store in
 * `.nessie-sandbox.json`.
 */
import { z } from "zod";
import { readCredential } from "@/lib/providers/mode";

/** Local file written by `pnpm nessie:seed`. Gitignored. It holds ids, not the key. */
export const NESSIE_SEED_IDS_FILENAME = ".nessie-sandbox.json";

/** Health and read fallback when the sandbox list is empty and no ids are configured. */
export const EMPTY_SANDBOX_REASON = "degraded: empty sandbox";

/** Ids the adapter will read. Every field is null when that variable is unset. */
export interface NessieSeededIds {
  alexCustomerId: string | null;
  alexCheckingAccountId: string | null;
  alexSavingsAccountId: string | null;
  jordanCustomerId: string | null;
  jordanCheckingAccountId: string | null;
  jordanSavingsAccountId: string | null;
  testCustomerId: string | null;
  testCheckingAccountId: string | null;
  testSavingsAccountId: string | null;
}

/** One persona block inside `.nessie-sandbox.json`. */
export interface NessieSeedFile {
  personas: {
    personaId: "alex" | "jordan";
    customerId: string;
    accounts: { nickname: string; providerAccountId: string }[];
  }[];
}

const seedFileSchema = z
  .object({
    personas: z.array(
      z
        .object({
          personaId: z.enum(["alex", "jordan"]),
          customerId: z.string().min(1),
          accounts: z.array(
            z
              .object({
                nickname: z.string().min(1),
                providerAccountId: z.string().min(1),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
  })
  .passthrough();

/**
 * @param env - Environment map.
 * @returns Ids from `NESSIE_ALEX_*`, `NESSIE_JORDAN_*`, and the legacy `NESSIE_TEST_*` names.
 * Side effects: none.
 */
export function seededIdsFromEnv(env: Record<string, string | undefined>): NessieSeededIds {
  return {
    alexCustomerId: readCredential(env, "NESSIE_ALEX_CUSTOMER_ID"),
    alexCheckingAccountId: readCredential(env, "NESSIE_ALEX_CHECKING_ACCOUNT_ID"),
    alexSavingsAccountId: readCredential(env, "NESSIE_ALEX_SAVINGS_ACCOUNT_ID"),
    jordanCustomerId: readCredential(env, "NESSIE_JORDAN_CUSTOMER_ID"),
    jordanCheckingAccountId: readCredential(env, "NESSIE_JORDAN_CHECKING_ACCOUNT_ID"),
    jordanSavingsAccountId: readCredential(env, "NESSIE_JORDAN_SAVINGS_ACCOUNT_ID"),
    testCustomerId: readCredential(env, "NESSIE_TEST_CUSTOMER_ID"),
    testCheckingAccountId: readCredential(env, "NESSIE_TEST_CHECKING_ACCOUNT_ID"),
    testSavingsAccountId: readCredential(env, "NESSIE_TEST_SAVINGS_ACCOUNT_ID"),
  };
}

/**
 * @param ids - Resolved ids.
 * @returns True when at least one customer or account id is set.
 * Side effects: none.
 */
export function hasSeededNessieIds(ids: NessieSeededIds): boolean {
  return Object.values(ids).some((value) => value !== null);
}

/**
 * @param body - Parsed JSON from the seed file.
 * @returns The file, or null when it is not the id document.
 * Side effects: none. The API key is not read even if a field with that name is present.
 */
export function parseNessieSeedFile(body: unknown): NessieSeedFile | null {
  const parsed = seedFileSchema.safeParse(body);
  if (!parsed.success) return null;
  return {
    personas: parsed.data.personas.map((persona) => ({
      personaId: persona.personaId,
      customerId: persona.customerId,
      accounts: persona.accounts.map((account) => ({
        nickname: account.nickname,
        providerAccountId: account.providerAccountId,
      })),
    })),
  };
}

/**
 * @param file - Seed file.
 * @returns The same ids the env vars would carry.
 * Side effects: none.
 */
export function seededIdsFromFile(file: NessieSeedFile): NessieSeededIds {
  const ids = seededIdsFromEnv({});
  for (const persona of file.personas) {
    if (persona.personaId === "alex") ids.alexCustomerId = persona.customerId;
    else ids.jordanCustomerId = persona.customerId;
    for (const account of persona.accounts) {
      const savings = /savings/i.test(account.nickname);
      if (persona.personaId === "alex") {
        if (savings) ids.alexSavingsAccountId = account.providerAccountId;
        else ids.alexCheckingAccountId = account.providerAccountId;
      } else if (savings) ids.jordanSavingsAccountId = account.providerAccountId;
      else ids.jordanCheckingAccountId = account.providerAccountId;
    }
  }
  return ids;
}

/**
 * Loads ids from the environment, then from the seed file when the environment has none.
 *
 * A custom `env` object does not read `.nessie-sandbox.json` unless
 * `NESSIE_SEED_IDS_FILE` is set on that object. The process environment reads
 * the default file outside of Vitest.
 *
 * @param env - Environment map. Compared to `process.env` to decide the default path.
 * @param readFile - Reads a UTF-8 file. The adapter passes `readFileSync`.
 * @returns Env ids, file ids, or all nulls. A missing or invalid file yields the env ids.
 * Side effects: reads the seed file when a path is selected.
 */
export function loadSeededNessieIds(
  env: Record<string, string | undefined>,
  readFile: (path: string) => string,
): NessieSeededIds {
  const fromEnv = seededIdsFromEnv(env);
  if (hasSeededNessieIds(fromEnv)) return fromEnv;
  const path = seedFilePath(env);
  if (!path) return fromEnv;
  try {
    const parsed = parseNessieSeedFile(JSON.parse(readFile(path)));
    return parsed ? seededIdsFromFile(parsed) : fromEnv;
  } catch {
    return fromEnv;
  }
}

/**
 * @param file - Ids returned by the seed.
 * @returns Env lines for `.env.local`. The API key is not included.
 * Side effects: none.
 */
export function formatSeedEnvLines(file: NessieSeedFile): string {
  const lines = [`NESSIE_SEED_IDS_FILE=${NESSIE_SEED_IDS_FILENAME}`];
  for (const persona of file.personas) {
    const prefix = persona.personaId === "alex" ? "NESSIE_ALEX" : "NESSIE_JORDAN";
    lines.push(`${prefix}_CUSTOMER_ID=${persona.customerId}`);
    for (const account of persona.accounts) {
      const kind = /savings/i.test(account.nickname) ? "SAVINGS" : "CHECKING";
      lines.push(`${prefix}_${kind}_ACCOUNT_ID=${account.providerAccountId}`);
    }
  }
  return lines.join("\n");
}

/**
 * @param env - Environment map.
 * @returns A path, or null when this process should not touch the seed file.
 * Side effects: none.
 */
function seedFilePath(env: Record<string, string | undefined>): string | null {
  if (Object.prototype.hasOwnProperty.call(env, "NESSIE_SEED_IDS_FILE")) {
    return readCredential(env, "NESSIE_SEED_IDS_FILE");
  }
  if (env !== process.env) return null;
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") return null;
  return NESSIE_SEED_IDS_FILENAME;
}
