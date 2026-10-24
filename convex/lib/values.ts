/**
 * @module
 * Small document helpers shared by Convex mutations.
 * Cents stay integers. Undefined fields are omitted so Convex validators accept the row.
 */

/** A Convex document without a generated `Id` brand. `_id` is the system id. */
export type Doc = {
  _id: string;
  _creationTime: number;
} & Record<string, unknown>;

/**
 * Drops keys whose value is `undefined`. Nested objects are left as given.
 *
 * @param value - A row or patch about to be written.
 * @returns The same entries, without undefined values.
 * Side effects: none.
 */
export function omitUndefined<T extends Record<string, unknown>>(value: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) out[key] = item;
  }
  return out as T;
}

/**
 * Reads a required string field.
 *
 * @param doc - Stored row.
 * @param key - Field name.
 * @returns The string.
 * @throws If the field is missing or not a string.
 * Side effects: none.
 */
export function str(doc: Doc, key: string): string {
  const value = doc[key];
  if (typeof value !== "string") {
    throw new Error(`Expected ${key} to be a string.`);
  }
  return value;
}

/**
 * Reads a required number field. Callers that need cents still check integrality.
 *
 * @param doc - Stored row.
 * @param key - Field name.
 * @returns The number.
 * @throws If the field is missing or not a number.
 * Side effects: none.
 */
export function num(doc: Doc, key: string): number {
  const value = doc[key];
  if (typeof value !== "number") {
    throw new Error(`Expected ${key} to be a number.`);
  }
  return value;
}

/**
 * Reads an optional string.
 *
 * @param doc - Stored row.
 * @param key - Field name.
 * @returns The string, or undefined when the field was not stored.
 * @throws If the field is present and not a string.
 * Side effects: none.
 */
export function optStr(doc: Doc, key: string): string | undefined {
  const value = doc[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new Error(`Expected ${key} to be a string.`);
  }
  return value;
}
