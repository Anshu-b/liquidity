/**
 * @module
 * Scenario calendar dates.
 *
 * Financial dates are `YYYY-MM-DD` in the scenario calendar. They are not
 * instants, and they must not be parsed with `new Date("2026-10-24")`, which
 * some engines treat as UTC midnight and then shift into the previous local
 * day. Timestamps that record when an observation was stored use a separate
 * ISO-8601 datetime schema.
 */
import { z } from "zod";

declare const isoDateBrand: unique symbol;

/** A validated `YYYY-MM-DD` scenario date. October 24, 2026 is `2026-10-24`. */
export type IsoDate = string & { readonly [isoDateBrand]: "YYYY-MM-DD" };

/**
 * Fixed "today" for every seeded demo and fixture. Reproducible plans depend
 * on this not following the wall clock.
 */
export const DEMO_AS_OF_DATE = "2026-10-24" as IsoDate;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Brands a calendar date after checking that it exists in the proleptic
 * Gregorian calendar. The check uses UTC fields so the host timezone cannot
 * move the day.
 *
 * @param value - Candidate `YYYY-MM-DD` string.
 * @returns The branded date.
 * @throws If the shape is wrong or the month/day combination does not exist.
 */
export function isoDate(value: string): IsoDate {
  const match = ISO_DATE.exec(value);
  if (!match) {
    throw new Error(`ISO date must be YYYY-MM-DD. Received ${value}.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const valid =
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
  if (!valid) {
    throw new Error(`ISO date is not a real calendar day: ${value}.`);
  }
  return value as IsoDate;
}

/** Zod schema whose output is a branded scenario date. */
export const isoDateSchema = z
  .string()
  .regex(ISO_DATE, "expected YYYY-MM-DD")
  .refine((value) => {
    try {
      isoDate(value);
      return true;
    } catch {
      return false;
    }
  }, "expected a real calendar date")
  .transform((value): IsoDate => value as IsoDate);

/**
 * Zod schema for an observation timestamp.
 * Requires an explicit offset (`Z` or `±hh:mm`) so a stored instant is unambiguous.
 */
export const isoDateTimeSchema = z.string().datetime({ offset: true });
