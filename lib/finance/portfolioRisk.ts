/**
 * @module
 * Concentration of a marked book.
 *
 * HHI is `sum(mark^2) / sum(mark)^2` on positive integer-cent marks. Names
 * with a missing or non-positive mark are listed and left out of the sum.
 * The index is published to 6 decimal places. It is not a forecast.
 */
import { FinanceError } from "@/lib/finance/errors";
import { roundDiv } from "@/lib/finance/money";

/** One marked holding. `markCents` is the fiat value used as the weight. */
export interface MarkedWeight {
  instrumentKey: string;
  /** Integer cents. Non-positive marks are excluded from the index. */
  markCents: number;
}

/** Herfindahl index on the marks that were usable. */
export interface Concentration {
  /** Index from 0 to 1, or null when no positive mark exists. Six decimal places. */
  hhi: number | null;
  /** Keys that entered the sum. */
  includedKeys: string[];
  /** Keys skipped because the mark was missing or not a positive integer. */
  excludedKeys: string[];
}

/**
 * Herfindahl-Hirschman index of instrument weights.
 * Weights are the marks themselves: `weight_i = mark_i / sum(mark)`.
 * Squared weights are summed in integer cents so the same book always returns
 * the same 6-decimal figure.
 *
 * @param marks - One row per instrument. Duplicate keys are summed.
 * @returns The index and the keys that were left out.
 * @throws FinanceError `bad_price` when a mark is not a safe integer.
 * Side effects: none.
 */
export function herfindahlIndex(marks: readonly MarkedWeight[]): Concentration {
  const totals = new Map<string, bigint>();
  const excluded: string[] = [];
  for (const row of marks) {
    if (!Number.isSafeInteger(row.markCents)) {
      throw new FinanceError(
        "bad_price",
        "A concentration mark must be an integer number of cents.",
      );
    }
    if (row.markCents <= 0) {
      excluded.push(row.instrumentKey);
      continue;
    }
    const prior = totals.get(row.instrumentKey) ?? 0n;
    totals.set(row.instrumentKey, prior + BigInt(row.markCents));
  }
  if (totals.size === 0) {
    return { hhi: null, includedKeys: [], excludedKeys: excluded };
  }
  let total = 0n;
  let sumSquares = 0n;
  const included = [...totals.keys()].sort();
  for (const key of included) {
    const mark = totals.get(key) ?? 0n;
    total += mark;
    sumSquares += mark * mark;
  }
  const scale = 1_000_000n;
  const scaled = roundDiv(sumSquares * scale, total * total);
  return {
    hhi: Number(scaled) / 1_000_000,
    includedKeys: included,
    excludedKeys: excluded,
  };
}
