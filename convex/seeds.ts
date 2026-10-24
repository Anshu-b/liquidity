/**
 * @module
 * Copies the committed Alex and Jordan JSON into session-scoped rows.
 *
 * Convex does not import `lib/demo`. The JSON files are the same bytes the
 * seed gate validates. `executionEnabled` is forced false. Origins other than
 * `scenario` and `manual_demo` are rejected so a fixture cannot be relabeled
 * as a live provider observation.
 */

import alexJson from "../data/demo/alex.json";
import jordanJson from "../data/demo/jordan.json";
import { CONTRACT_SCHEMA_VERSION } from "../lib/contracts/version";
import { omitUndefined } from "./lib/values";

/** Rows ready to insert. Each object already includes `sessionId` where required. */
export interface SeedRows {
  persona: Record<string, unknown>;
  accounts: Record<string, unknown>[];
  holdings: Record<string, unknown>[];
  properties: Record<string, unknown>[];
  obligations: Record<string, unknown>[];
  inflows: Record<string, unknown>[];
  policy: Record<string, unknown>;
  transactions: Record<string, unknown>[];
  hypotheticalFacilities: Record<string, unknown>[];
}

/** Thrown when the committed JSON leaves the shape this cloner understands. */
export class SeedError extends Error {
  /**
   * @param message - Safe explanation. Does not include a token or a provider body.
   */
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

const ALLOWED_ORIGINS = new Set(["scenario", "manual_demo"]);

/**
 * Builds the rows for one persona.
 *
 * @param sessionId - Owning session. Stamped onto every row.
 * @param personaId - `alex` or `jordan`. Test-only ids are not accepted.
 * @returns Documents to insert. Account `executionEnabled` is false.
 * @throws {SeedError} When the JSON is the wrong persona, the wrong schema
 * version, or carries a live-provider origin.
 * Side effects: none. The caller inserts.
 */
export function loadSeed(sessionId: string, personaId: "alex" | "jordan"): SeedRows {
  const source = personaId === "alex" ? alexJson : jordanJson;
  return loadSeedFromUnknown(sessionId, personaId, source);
}

/**
 * Clones an arbitrary JSON value. Tests use this to prove a live origin is rejected
 * and that `executionEnabled` is forced false. Production create uses {@link loadSeed}.
 *
 * @param sessionId - Stamped onto every row.
 * @param expectedId - Persona the seed must name.
 * @param input - JSON object.
 * @returns Session-scoped rows.
 * @throws {SeedError} When the value is not a cloneable scenario seed.
 * Side effects: none.
 */
export function loadSeedFromUnknown(
  sessionId: string,
  expectedId: "alex" | "jordan",
  input: unknown,
): SeedRows {
  return stamp(sessionId, normalizeSeed(input, expectedId));
}

/**
 * Counts the facts the scenario-compat check needs.
 *
 * @param personaId - `alex` or `jordan`.
 * @returns Unverified inflows and holdings in the canonical seed.
 * @throws {SeedError} When the seed cannot be normalized.
 * Side effects: none.
 */
export function seedFacts(personaId: "alex" | "jordan"): {
  unverifiedInflowCount: number;
  holdingCount: number;
} {
  const rows = normalizeSeed(personaId === "alex" ? alexJson : jordanJson, personaId);
  return {
    unverifiedInflowCount: rows.inflows.filter((row) => row.verified === false).length,
    holdingCount: rows.holdings.length,
  };
}

interface NormalizedSeed {
  persona: Record<string, unknown>;
  accounts: Record<string, unknown>[];
  holdings: Record<string, unknown>[];
  properties: Record<string, unknown>[];
  obligations: Record<string, unknown>[];
  inflows: Record<string, unknown>[];
  policy: Record<string, unknown>;
  transactions: Record<string, unknown>[];
  hypotheticalFacilities: Record<string, unknown>[];
}

function normalizeSeed(input: unknown, expectedId: "alex" | "jordan"): NormalizedSeed {
  const seed = record(input, "seed");
  if (seed.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    throw new SeedError("Seed schema version does not match the contract.");
  }
  if (seed.id !== expectedId) {
    throw new SeedError("Seed id does not match the requested persona.");
  }
  const accounts = arrayOf(seed.accounts, "accounts").map((item, index) =>
    account(record(item, `accounts.${index}`), expectedId),
  );
  return {
    persona: {
      personaId: expectedId,
      seedKey: `${expectedId}:${CONTRACT_SCHEMA_VERSION}`,
      displayName: text(seed.displayName, "displayName"),
      scenarioLabel: text(seed.scenarioLabel, "scenarioLabel"),
      asOfDate: text(seed.asOfDate, "asOfDate"),
      fictional: true,
    },
    accounts,
    holdings: arrayOf(seed.holdings, "holdings").map((item, index) =>
      holding(record(item, `holdings.${index}`)),
    ),
    properties: arrayOf(seed.properties, "properties").map((item, index) =>
      property(record(item, `properties.${index}`)),
    ),
    obligations: arrayOf(seed.obligations, "obligations").map((item, index) =>
      obligation(record(item, `obligations.${index}`)),
    ),
    inflows: arrayOf(seed.inflows, "inflows").map((item, index) =>
      inflow(record(item, `inflows.${index}`)),
    ),
    policy: policy(record(seed.policy, "policy")),
    transactions: arrayOf(seed.transactions, "transactions").map((item, index) =>
      transaction(record(item, `transactions.${index}`), expectedId),
    ),
    hypotheticalFacilities: arrayOf(seed.hypotheticalFacilities, "hypotheticalFacilities").map(
      (item, index) => facility(record(item, `hypotheticalFacilities.${index}`)),
    ),
  };
}

function stamp(sessionId: string, seed: NormalizedSeed): SeedRows {
  const personaId = seed.persona.personaId;
  const withSession = (row: Record<string, unknown>) => ({ sessionId, ...row });
  const withPersona = (row: Record<string, unknown>) => ({ sessionId, personaId, ...row });
  return {
    persona: withSession(seed.persona),
    accounts: seed.accounts.map(withSession),
    holdings: seed.holdings.map(withSession),
    properties: seed.properties.map(withPersona),
    obligations: seed.obligations.map(withPersona),
    inflows: seed.inflows.map(withPersona),
    policy: withPersona(seed.policy),
    transactions: seed.transactions.map(withSession),
    hypotheticalFacilities: seed.hypotheticalFacilities.map(withPersona),
  };
}

function account(row: Record<string, unknown>, personaId: string): Record<string, unknown> {
  if (row.personaId !== personaId) {
    throw new SeedError("Account personaId does not match the seed.");
  }
  const terms =
    row.creditTerms === undefined ? undefined : creditTerms(record(row.creditTerms, "creditTerms"));
  return omitUndefined({
    personaId,
    accountId: text(row.id, "account.id"),
    kind: text(row.kind, "account.kind"),
    name: text(row.name, "account.name"),
    ...optionalNumbers(row, [
      "balanceCents",
      "marketValueCents",
      "creditLimitCents",
      "availableCreditCents",
      "outstandingBalanceCents",
      "apr",
      "apy",
      "statementBalanceCents",
      "currentBalanceCents",
      "minimumDueCents",
    ]),
    ...optionalStrings(row, ["dueDate", "statementCloseDate", "institution", "providerAccountId"]),
    ...optionalBooleans(row, ["gracePeriodAssumed"]),
    creditFacility:
      row.creditFacility === undefined ? undefined : text(row.creditFacility, "creditFacility"),
    creditTerms: terms,
    observation: observation(row.observation, "account.observation"),
    includedInForecast: bool(row.includedInForecast, "includedInForecast"),
    fundingEligible: bool(row.fundingEligible, "fundingEligible"),
    executionEnabled: false,
  });
}

function holding(row: Record<string, unknown>): Record<string, unknown> {
  return {
    holdingId: text(row.id, "holding.id"),
    accountId: text(row.accountId, "holding.accountId"),
    assetKind: text(row.assetKind, "holding.assetKind"),
    symbol: text(row.symbol, "holding.symbol"),
    units: text(row.units, "holding.units"),
    unitPriceCents: integer(row.unitPriceCents, "holding.unitPriceCents"),
    estimatedMarketValueCents: integer(
      row.estimatedMarketValueCents,
      "holding.estimatedMarketValueCents",
    ),
    lots: arrayOf(row.lots, "holding.lots").map((lot, index) =>
      taxLot(record(lot, `lots.${index}`)),
    ),
    collateralPledged: bool(row.collateralPledged, "collateralPledged"),
    observation: observation(row.observation, "holding.observation"),
  };
}

function taxLot(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: text(row.id, "lot.id"),
    acquiredOn: text(row.acquiredOn, "lot.acquiredOn"),
    quantity: text(row.quantity, "lot.quantity"),
    remainingCostBasisCents: integer(row.remainingCostBasisCents, "lot.remainingCostBasisCents"),
    eligibleForSpecificIdentification: bool(
      row.eligibleForSpecificIdentification,
      "eligibleForSpecificIdentification",
    ),
  };
}

function property(row: Record<string, unknown>): Record<string, unknown> {
  return omitUndefined({
    propertyId: text(row.id, "property.id"),
    locationRegion: text(row.locationRegion, "locationRegion"),
    boughtOn: text(row.boughtOn, "boughtOn"),
    purchasePriceCents: integer(row.purchasePriceCents, "purchasePriceCents"),
    outstandingMortgageCents: integer(row.outstandingMortgageCents, "outstandingMortgageCents"),
    ...optionalNumbers(row, ["hpiOriginal", "hpiLatest", "estimatedValueCents"]),
    ...optionalStrings(row, ["indexSeriesId", "estimateDate"]),
    valuationMethod: text(row.valuationMethod, "valuationMethod"),
    observation: observation(row.observation, "property.observation"),
  });
}

function obligation(row: Record<string, unknown>): Record<string, unknown> {
  return omitUndefined({
    obligationId: text(row.id, "obligation.id"),
    type: text(row.type, "obligation.type"),
    title: text(row.title, "obligation.title"),
    amountCents: integer(row.amountCents, "obligation.amountCents"),
    dueDate: text(row.dueDate, "obligation.dueDate"),
    status: text(row.status, "obligation.status"),
    verified: bool(row.verified, "obligation.verified"),
    minimumPaymentCents:
      row.minimumPaymentCents === undefined
        ? undefined
        : integer(row.minimumPaymentCents, "minimumPaymentCents"),
    accountId:
      row.accountId === undefined ? undefined : text(row.accountId, "obligation.accountId"),
  });
}

function inflow(row: Record<string, unknown>): Record<string, unknown> {
  return omitUndefined({
    inflowId: text(row.id, "inflow.id"),
    title: text(row.title, "inflow.title"),
    amountCents: integer(row.amountCents, "inflow.amountCents"),
    expectedOn: text(row.expectedOn, "inflow.expectedOn"),
    receivedOn:
      row.receivedOn === undefined ? undefined : text(row.receivedOn, "inflow.receivedOn"),
    verified: bool(row.verified, "inflow.verified"),
  });
}

function policy(row: Record<string, unknown>): Record<string, unknown> {
  return {
    checkingFloorCents: integer(row.checkingFloorCents, "checkingFloorCents"),
    savingsFloorCents: integer(row.savingsFloorCents, "savingsFloorCents"),
    requireApprovalForEveryTransfer: bool(
      row.requireApprovalForEveryTransfer,
      "requireApprovalForEveryTransfer",
    ),
    allowSales: bool(row.allowSales, "allowSales"),
    allowBorrowing: bool(row.allowBorrowing, "allowBorrowing"),
    protectRetirementAccounts: bool(row.protectRetirementAccounts, "protectRetirementAccounts"),
    paymentBufferDays: integer(row.paymentBufferDays, "paymentBufferDays"),
    notifyThresholdCents: integer(row.notifyThresholdCents, "notifyThresholdCents"),
  };
}

function transaction(row: Record<string, unknown>, personaId: string): Record<string, unknown> {
  if (row.personaId !== personaId) {
    throw new SeedError("Transaction personaId does not match the seed.");
  }
  return omitUndefined({
    personaId,
    transactionId: text(row.id, "transaction.id"),
    bookedOn: text(row.bookedOn, "transaction.bookedOn"),
    postedOn: row.postedOn === undefined ? undefined : text(row.postedOn, "transaction.postedOn"),
    eventPriority: integer(row.eventPriority, "eventPriority"),
    description: text(row.description, "transaction.description"),
    kind: text(row.kind, "transaction.kind"),
    legs: arrayOf(row.legs, "transaction.legs").map((leg, index) => {
      const item = record(leg, `legs.${index}`);
      return {
        id: text(item.id, "leg.id"),
        accountId: text(item.accountId, "leg.accountId"),
        amountCents: integer(item.amountCents, "leg.amountCents"),
        memo: text(item.memo, "leg.memo"),
      };
    }),
    observation: observation(row.observation, "transaction.observation"),
  });
}

function facility(row: Record<string, unknown>): Record<string, unknown> {
  if (row.eligibleForDueDateFeasibility !== false || row.scenarioOnly !== true) {
    throw new SeedError("A hypothetical facility must stay scenario-only and ineligible.");
  }
  return {
    facilityId: text(row.id, "facility.id"),
    kind: text(row.kind, "facility.kind"),
    title: text(row.title, "facility.title"),
    disclosure: text(row.disclosure, "facility.disclosure"),
    eligibleForDueDateFeasibility: false as const,
    scenarioOnly: true as const,
  };
}

function creditTerms(row: Record<string, unknown>): Record<string, unknown> {
  return omitUndefined({
    rateVariability: text(row.rateVariability, "rateVariability"),
    maxLtv: row.maxLtv === undefined ? undefined : numberValue(row.maxLtv, "maxLtv"),
    collateralAccountIds:
      row.collateralAccountIds === undefined
        ? undefined
        : arrayOf(row.collateralAccountIds, "collateralAccountIds").map((id, index) =>
            text(id, `collateralAccountIds.${index}`),
          ),
  });
}

function observation(value: unknown, field: string): Record<string, unknown> {
  const row = record(value, field);
  const origin = text(row.origin, `${field}.origin`);
  if (!ALLOWED_ORIGINS.has(origin)) {
    throw new SeedError(`Seed origin at ${field} is not a scenario origin.`);
  }
  return omitUndefined({
    origin,
    observedAt: text(row.observedAt, `${field}.observedAt`),
    verification: text(row.verification, `${field}.verification`),
    providerReference:
      row.providerReference === undefined
        ? undefined
        : text(row.providerReference, `${field}.providerReference`),
  });
}

function optionalNumbers(
  row: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (row[key] !== undefined) out[key] = numberValue(row[key], key);
  }
  return out;
}

function optionalStrings(
  row: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (row[key] !== undefined) out[key] = text(row[key], key);
  }
  return out;
}

function optionalBooleans(
  row: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (row[key] !== undefined) out[key] = bool(row[key], key);
  }
  return out;
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new SeedError(`Seed field ${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function arrayOf(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new SeedError(`Seed field ${field} must be an array.`);
  return value;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new SeedError(`Seed field ${field} must be a non-empty string.`);
  }
  return value;
}

function bool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw new SeedError(`Seed field ${field} must be a boolean.`);
  return value;
}

function integer(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new SeedError(`Seed field ${field} must be an integer.`);
  }
  return value;
}

function numberValue(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SeedError(`Seed field ${field} must be a finite number.`);
  }
  return value;
}
