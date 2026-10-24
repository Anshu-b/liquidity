/**
 * @module
 * Narrow database wrapper around a Convex context.
 *
 * Function files call `queryGeneric` from `convex/server` because this repo has
 * no `convex/_generated` directory. The generated `DataModel` is therefore
 * absent, and this wrapper is the typed surface the helpers share. The cast is
 * unchecked; table and index names match `convex/schema.ts`.
 */

import type { Doc } from "./values";

/** Chain of equality constraints on an index prefix. */
export interface IndexRange {
  eq(field: string, value: string | number): IndexRange;
}

/** Query or mutation database handle. */
export interface Db {
  get(id: string): Promise<Doc | null>;
  insert(table: string, value: Record<string, unknown>): Promise<string>;
  patch(id: string, value: Record<string, unknown>): Promise<void>;
  delete(id: string): Promise<void>;
  query(table: string): {
    withIndex(
      index: string,
      builder: (range: IndexRange) => unknown,
    ): {
      unique(): Promise<Doc | null>;
      collect(): Promise<Doc[]>;
    };
  };
}

/**
 * Adapts a Convex query or mutation context to {@link Db}.
 *
 * @param ctx - Convex `ctx`. Only `db` is used.
 * @returns The database handle.
 * Side effects: none. Later calls read or write through `ctx`.
 */
export function database(ctx: { db: unknown }): Db {
  return ctx.db as Db;
}

/**
 * Loads the single row matching an index prefix, or null.
 *
 * @param db - Database handle.
 * @param table - Table name.
 * @param index - Index name. Its first field is `sessionId` for every table.
 * @param fields - Equality pairs in index order.
 * @returns The row, or null when none match.
 * @throws If more than one row matches. That is a broken invariant.
 * Side effects: reads the table.
 */
export async function uniqueByIndex(
  db: Db,
  table: string,
  index: string,
  fields: Record<string, string | number>,
): Promise<Doc | null> {
  return db
    .query(table)
    .withIndex(index, (range) => constrain(range, fields))
    .unique();
}

/**
 * Loads every row matching an index prefix, in index order.
 *
 * @param db - Database handle.
 * @param table - Table name.
 * @param index - Index name.
 * @param fields - Equality pairs in index order.
 * @returns Matching rows. An empty array when none match.
 * Side effects: reads the table.
 */
export async function collectByIndex(
  db: Db,
  table: string,
  index: string,
  fields: Record<string, string | number>,
): Promise<Doc[]> {
  return db
    .query(table)
    .withIndex(index, (range) => constrain(range, fields))
    .collect();
}

/**
 * Deletes every row in a session for one table.
 *
 * @param db - Database handle.
 * @param table - Table name.
 * @param index - An index whose first field is `sessionId`.
 * @param sessionId - Owning session.
 * @returns How many rows were deleted.
 * Side effects: deletes those rows. Audit rows are not passed here.
 */
export async function deleteSessionRows(
  db: Db,
  table: string,
  index: string,
  sessionId: string,
): Promise<number> {
  const rows = await collectByIndex(db, table, index, { sessionId });
  for (const row of rows) {
    await db.delete(row._id);
  }
  return rows.length;
}

function constrain(range: IndexRange, fields: Record<string, string | number>): IndexRange {
  let next = range;
  for (const [field, value] of Object.entries(fields)) {
    next = next.eq(field, value);
  }
  return next;
}
