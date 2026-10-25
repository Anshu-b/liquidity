/**
 * @module
 * Shared helpers for finance unit tests.
 *
 * Loads a numeric persona from `data/testing` or accepts a demo seed, and
 * builds the optimizer input without reading the wall clock.
 */
import { readFileSync } from "node:fs";
import type { FundingAction, FundingDecision, IsoDate } from "@/lib/contracts";
import { fundingDecisionSchema } from "@/lib/contracts";
import { personaSeedSchema, type PersonaSeed } from "@/lib/demo/schema";
import { enumerateFundingSources, optimizeFunding, type OptimizeInput } from "@/lib/finance";

/** Scenario timestamp stored on every plan in these tests. */
export const CREATED_AT = "2026-10-24T00:00:00.000Z";

/**
 * @param name - File stem under `data/testing`, such as `t01`.
 * @returns A schema-valid persona.
 * Side effects: reads one JSON file.
 */
export function loadTestingPersona(name: string): PersonaSeed {
  const raw: unknown = JSON.parse(
    readFileSync(new URL(`../../data/testing/${name}.json`, import.meta.url), "utf8"),
  );
  return personaSeedSchema.parse(raw);
}

/**
 * @param persona - Validated seed.
 * @param extra - Stress, createdAt, or a replaced inflow list.
 * @returns The optimizer input. Unpaid obligations are selected.
 * Side effects: none.
 */
export function toOptimizeInput(
  persona: PersonaSeed,
  extra: Partial<OptimizeInput> = {},
): OptimizeInput {
  return {
    asOfDate: persona.asOfDate,
    horizonDays: 60,
    accounts: persona.accounts,
    obligations: persona.obligations,
    inflows: persona.inflows,
    policy: persona.policy,
    transactions: persona.transactions,
    holdings: persona.holdings,
    properties: persona.properties,
    hypotheticalFacilities: persona.hypotheticalFacilities,
    obligationIds: persona.obligations
      .filter((obligation) => obligation.status !== "paid")
      .map((obligation) => obligation.id),
    createdAt: CREATED_AT,
    ...extra,
  };
}

/**
 * @param persona - Seed to plan.
 * @param extra - Optional stress or inflow override.
 * @returns A decision that already passed the funding contract schema.
 * Side effects: none.
 */
export function decide(persona: PersonaSeed, extra: Partial<OptimizeInput> = {}): FundingDecision {
  return fundingDecisionSchema.parse(optimizeFunding(toOptimizeInput(persona, extra)));
}

/**
 * @param actions - Plan actions.
 * @param kind - Funding kind to sum.
 * @returns Integer cents.
 * Side effects: none.
 */
export function sumKind(actions: readonly FundingAction[], kind: FundingAction["kind"]): number {
  return actions
    .filter((action) => action.kind === kind)
    .reduce((total, action) => total + action.amountCents, 0);
}

/**
 * Sale marks `enumerateFundingSources` publishes for one persona.
 *
 * @param persona - Seed whose holdings are priced.
 * @param kind - `sell_security` or `sell_crypto`.
 * @param shock - True applies `stressMarketDrop: 0.25`. False leaves marks alone.
 * @returns The sum of those lots' available cents. It does not read a studio view.
 * Side effects: none.
 */
export function saleMarkCents(
  persona: PersonaSeed,
  kind: "sell_security" | "sell_crypto",
  shock: boolean,
): number {
  const sources = enumerateFundingSources(
    toOptimizeInput(persona, shock ? { stressMarketDrop: 0.25 } : {}),
  ).sources;
  return sources
    .filter((source) => source.kind === kind)
    .reduce((total, source) => total + source.availableCents, 0);
}

/**
 * @param persona - Seed whose October payroll should move.
 * @param expectedOn - New expected date.
 * @returns A copy. The imported persona is not mutated.
 * Side effects: none.
 */
export function delayInflow(
  persona: PersonaSeed,
  inflowId: string,
  expectedOn: IsoDate,
): PersonaSeed {
  return {
    ...persona,
    inflows: persona.inflows.map((inflow) =>
      inflow.id === inflowId ? { ...inflow, expectedOn } : inflow,
    ),
  };
}
