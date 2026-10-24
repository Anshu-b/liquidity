/**
 * @module
 * Day-level cash-flow projector.
 *
 * Pure: the same snapshot always produces the same rows. No clock, no randomness,
 * no network, no language model. Two lanes are required. `protected` ignores
 * unconfirmed inflows. `conditional` includes them and flags every decision that
 * depends on them. Agent A implements this file.
 */
import type {
  DailyForecast,
  FinancialAccount,
  HorizonDays,
  Inflow,
  IsoDate,
  Obligation,
  Policy,
  Transaction,
} from "@/lib/contracts";
import { notImplemented } from "@/lib/stub";

/** Slice of a snapshot the projector is allowed to see. */
export interface ProjectionInput {
  asOfDate: IsoDate;
  horizonDays: HorizonDays;
  accounts: readonly FinancialAccount[];
  obligations: readonly Obligation[];
  inflows: readonly Inflow[];
  policy: Policy;
  /** Booked history. Empty is valid. Opening balances live on the accounts. */
  transactions: readonly Transaction[];
}

/**
 * Projects one row per scenario day from `asOfDate` through the horizon.
 *
 * @param _input - Versioned snapshot slice.
 * @returns Ascending rows. A policy breach is reported on the day it happens, not hidden in an end balance.
 * @throws Always, until Agent A replaces this stub. It must not return a partial forecast.
 * Side effects: none.
 */
export function projectDailyBalances(_input: ProjectionInput): DailyForecast[] {
  return notImplemented("lib/finance/project.ts");
}
