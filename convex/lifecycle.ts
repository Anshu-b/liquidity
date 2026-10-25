/**
 * @module
 * Snapshot counter bumps and plan invalidation.
 * Both happen in the same mutation as the audit append. Rows are not deleted.
 */

import type { SessionRecord } from "./auth";
import { database, collectByIndex, deleteSessionRows } from "./lib/db";
import { nextSnapshotVersion } from "./lib/versionGuard";
import { isoFromMs } from "./lib/time";
import { omitUndefined, str, type Doc } from "./lib/values";
import { loadSeed, type SeedRows } from "./seeds";

/** Tables a reset replaces with a fresh seed. Audit, plans, and work items stay. */
/** Session guardrail rows. Reset removes them so the seed is the only state left. */
const GUARDRAIL_TABLES: readonly { table: string; index: string }[] = [
  { table: "assetPolicies", index: "by_session" },
  { table: "assetPolicyDrafts", index: "by_session" },
];

const SEED_TABLES: readonly { table: string; index: string }[] = [
  { table: "personas", index: "by_session" },
  { table: "accounts", index: "by_session_and_persona" },
  { table: "holdings", index: "by_session_and_account" },
  { table: "properties", index: "by_session_and_persona" },
  { table: "obligations", index: "by_session_and_due_date" },
  { table: "inflows", index: "by_session_and_date" },
  { table: "policies", index: "by_session" },
  { table: "transactions", index: "by_session_and_date" },
  { table: "hypotheticalFacilities", index: "by_session" },
  { table: "scenarioEvents", index: "by_session" },
];

/**
 * Inserts a cloned seed.
 *
 * @param ctx - Convex mutation context.
 * @param sessionId - Owning session.
 * @param personaId - `alex` or `jordan`, taken from the session row on reset.
 * @returns Nothing.
 * @throws {SeedError} When the committed JSON cannot be cloned.
 * Side effects: inserts seed rows.
 */
export async function insertSeed(
  ctx: { db: unknown },
  sessionId: string,
  personaId: "alex" | "jordan",
): Promise<void> {
  const db = database(ctx);
  const rows = loadSeed(sessionId, personaId);
  await insertRows(db, rows);
}

/**
 * Deletes seed rows and scenario events for a session. Does not delete plans,
 * work items, audit events, provider runs, or snapshot history.
 *
 * @param ctx - Convex mutation context.
 * @param sessionId - Owning session.
 * @returns Nothing.
 * Side effects: deletes the seed tables listed above.
 */
export async function deleteSeed(ctx: { db: unknown }, sessionId: string): Promise<void> {
  const db = database(ctx);
  for (const entry of SEED_TABLES) {
    await deleteSessionRows(db, entry.table, entry.index, sessionId);
  }
  for (const entry of GUARDRAIL_TABLES) {
    await deleteSessionRows(db, entry.table, entry.index, sessionId);
  }
}

/**
 * Marks every non-invalidated plan invalidated and not selected.
 *
 * @param ctx - Convex mutation context.
 * @param sessionId - Owning session.
 * @returns Contract plan ids that changed. Already-invalidated rows are skipped.
 * Side effects: patches `plans`. Does not delete them.
 */
export async function invalidateCurrentPlans(
  ctx: { db: unknown },
  sessionId: string,
): Promise<string[]> {
  const db = database(ctx);
  const plans = await collectByIndex(db, "plans", "by_session_and_version", { sessionId });
  const ids: string[] = [];
  for (const plan of plans) {
    if (plan.invalidated === true) continue;
    await db.patch(plan._id, { invalidated: true, selected: false });
    ids.push(str(plan, "planId"));
  }
  return ids;
}

/**
 * Increments the session counter and appends a history row.
 *
 * @param ctx - Convex mutation context.
 * @param session - Authenticated session. `snapshotVersion` is the pre-bump value.
 * @param reason - Stable token such as `session_reset` or `scenario_injected`.
 * @param nowMs - Server clock for the history timestamp.
 * @param forecastHash - Optional hash the handler computed. Omitted when there is none.
 * @returns The new counter.
 * Side effects: patches `demoSessions.snapshotVersion` and inserts `snapshotVersions`.
 */
export async function bumpSnapshot(
  ctx: { db: unknown },
  session: SessionRecord,
  reason: string,
  nowMs: number,
  forecastHash?: string,
): Promise<number> {
  const db = database(ctx);
  const version = nextSnapshotVersion(session.snapshotVersion);
  await db.patch(session._id, { snapshotVersion: version });
  await db.insert(
    "snapshotVersions",
    omitUndefined({
      sessionId: session.sessionId,
      version,
      reason,
      createdAt: isoFromMs(nowMs),
      forecastHash,
    }),
  );
  return version;
}

/**
 * Lists snapshot history for rate-limit checks.
 *
 * @param ctx - Convex context.
 * @param sessionId - Owning session.
 * @returns History rows in index order.
 * Side effects: reads `snapshotVersions`.
 */
export async function listSnapshotRows(ctx: { db: unknown }, sessionId: string): Promise<Doc[]> {
  const db = database(ctx);
  return collectByIndex(db, "snapshotVersions", "by_session", { sessionId });
}

async function insertRows(db: ReturnType<typeof database>, rows: SeedRows): Promise<void> {
  await db.insert("personas", rows.persona);
  for (const account of rows.accounts) await db.insert("accounts", account);
  for (const holding of rows.holdings) await db.insert("holdings", holding);
  for (const property of rows.properties) await db.insert("properties", property);
  for (const obligation of rows.obligations) await db.insert("obligations", obligation);
  for (const inflow of rows.inflows) await db.insert("inflows", inflow);
  await db.insert("policies", rows.policy);
  for (const transaction of rows.transactions) await db.insert("transactions", transaction);
  for (const facility of rows.hypotheticalFacilities) {
    await db.insert("hypotheticalFacilities", facility);
  }
}
