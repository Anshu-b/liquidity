/**
 * @module
 * Maps stored rows back to contract field names.
 * `accountId` becomes `id`. `sessionId` and system fields stay off the object.
 */

import type { Doc } from "./lib/values";
import { omitUndefined, optStr, str } from "./lib/values";

/**
 * Maps an account row to the contract shape.
 *
 * @param doc - `accounts` row.
 * @returns A `FinancialAccount`-shaped object. `executionEnabled` is the stored bit.
 * Side effects: none.
 */
export function mapAccount(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "accountId"),
    personaId: str(doc, "personaId"),
    kind: str(doc, "kind"),
    name: str(doc, "name"),
    ...optNum(doc, "balanceCents"),
    ...optNum(doc, "marketValueCents"),
    ...optNum(doc, "creditLimitCents"),
    ...optNum(doc, "availableCreditCents"),
    ...optNum(doc, "outstandingBalanceCents"),
    ...optNum(doc, "apr"),
    ...optNum(doc, "apy"),
    ...optNum(doc, "statementBalanceCents"),
    ...optNum(doc, "currentBalanceCents"),
    ...optNum(doc, "minimumDueCents"),
    ...optString(doc, "dueDate"),
    ...optString(doc, "statementCloseDate"),
    ...optBool(doc, "gracePeriodAssumed"),
    ...optString(doc, "institution"),
    ...optString(doc, "providerAccountId"),
    ...optString(doc, "creditFacility"),
    creditTerms: doc.creditTerms,
    observation: doc.observation,
    includedInForecast: flag(doc, "includedInForecast"),
    fundingEligible: flag(doc, "fundingEligible"),
    executionEnabled: flag(doc, "executionEnabled"),
  });
}

/**
 * Maps a holding row.
 *
 * @param doc - `holdings` row.
 * @returns A `Holding`-shaped object. `units` stays a decimal string.
 * Side effects: none.
 */
export function mapHolding(doc: Doc): Record<string, unknown> {
  return {
    id: str(doc, "holdingId"),
    accountId: str(doc, "accountId"),
    assetKind: str(doc, "assetKind"),
    symbol: str(doc, "symbol"),
    units: str(doc, "units"),
    unitPriceCents: requiredNum(doc, "unitPriceCents"),
    estimatedMarketValueCents: requiredNum(doc, "estimatedMarketValueCents"),
    lots: doc.lots,
    collateralPledged: flag(doc, "collateralPledged"),
    observation: doc.observation,
  };
}

/**
 * Maps a property row.
 *
 * @param doc - `properties` row.
 * @returns A `Property`-shaped object. Equity is not added here.
 * Side effects: none.
 */
export function mapProperty(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "propertyId"),
    locationRegion: str(doc, "locationRegion"),
    boughtOn: str(doc, "boughtOn"),
    purchasePriceCents: requiredNum(doc, "purchasePriceCents"),
    outstandingMortgageCents: requiredNum(doc, "outstandingMortgageCents"),
    ...optNum(doc, "hpiOriginal"),
    ...optNum(doc, "hpiLatest"),
    ...optString(doc, "indexSeriesId"),
    ...optString(doc, "estimateDate"),
    ...optNum(doc, "estimatedValueCents"),
    valuationMethod: str(doc, "valuationMethod"),
    observation: doc.observation,
  });
}

/**
 * Maps an obligation row.
 *
 * @param doc - `obligations` row. `amountCents` is integer cents.
 * @returns An `Obligation`-shaped object.
 * Side effects: none.
 */
export function mapObligation(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "obligationId"),
    type: str(doc, "type"),
    title: str(doc, "title"),
    amountCents: requiredNum(doc, "amountCents"),
    dueDate: str(doc, "dueDate"),
    status: str(doc, "status"),
    verified: flag(doc, "verified"),
    ...optNum(doc, "minimumPaymentCents"),
    ...optString(doc, "accountId"),
  });
}

/**
 * Maps an inflow row.
 *
 * @param doc - `inflows` row.
 * @returns An `Inflow`-shaped object. `verified: false` is conditional cash.
 * Side effects: none.
 */
export function mapInflow(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "inflowId"),
    title: str(doc, "title"),
    amountCents: requiredNum(doc, "amountCents"),
    expectedOn: str(doc, "expectedOn"),
    ...optString(doc, "receivedOn"),
    verified: flag(doc, "verified"),
  });
}

/**
 * Maps the policy row.
 *
 * @param doc - `policies` row. Floors are cents.
 * @returns A `Policy`-shaped object.
 * Side effects: none.
 */
export function mapPolicy(doc: Doc): Record<string, unknown> {
  return {
    checkingFloorCents: requiredNum(doc, "checkingFloorCents"),
    savingsFloorCents: requiredNum(doc, "savingsFloorCents"),
    requireApprovalForEveryTransfer: flag(doc, "requireApprovalForEveryTransfer"),
    allowSales: flag(doc, "allowSales"),
    allowBorrowing: flag(doc, "allowBorrowing"),
    protectRetirementAccounts: flag(doc, "protectRetirementAccounts"),
    paymentBufferDays: requiredNum(doc, "paymentBufferDays"),
    notifyThresholdCents: requiredNum(doc, "notifyThresholdCents"),
  };
}

/**
 * Maps a transaction row.
 *
 * @param doc - `transactions` row.
 * @returns A `Transaction`-shaped object.
 * Side effects: none.
 */
export function mapTransaction(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "transactionId"),
    personaId: str(doc, "personaId"),
    bookedOn: str(doc, "bookedOn"),
    ...optString(doc, "postedOn"),
    eventPriority: requiredNum(doc, "eventPriority"),
    description: str(doc, "description"),
    kind: str(doc, "kind"),
    legs: doc.legs,
    observation: doc.observation,
  });
}

/**
 * Maps a hypothetical facility. The ineligible and scenario-only bits stay literals.
 *
 * @param doc - `hypotheticalFacilities` row.
 * @returns A `HypotheticalFacility`-shaped object.
 * Side effects: none.
 */
export function mapFacility(doc: Doc): Record<string, unknown> {
  return {
    id: str(doc, "facilityId"),
    kind: str(doc, "kind"),
    title: str(doc, "title"),
    disclosure: str(doc, "disclosure"),
    eligibleForDueDateFeasibility: false,
    scenarioOnly: true,
  };
}

/**
 * Maps a plan row. The forecast array is returned separately by the workspace.
 *
 * @param doc - `plans` row.
 * @returns A `FundingPlan`-shaped object. Cents are the stored integers.
 * Side effects: none.
 */
export function mapPlan(doc: Doc): Record<string, unknown> {
  return {
    id: str(doc, "planId"),
    personaId: str(doc, "personaId"),
    version: requiredNum(doc, "version"),
    asOfDate: str(doc, "asOfDate"),
    obligationIds: doc.obligationIds,
    actions: doc.actions,
    status: str(doc, "status"),
    estimatedCostCents: doc.estimatedCostCents,
    costBreakdown: doc.costBreakdown,
    riskFlags: doc.riskFlags,
    explanationFacts: doc.explanationFacts,
    assumptionIds: doc.assumptionIds,
    forecastHash: str(doc, "forecastHash"),
    createdAt: str(doc, "createdAt"),
    contractSchemaVersion: str(doc, "contractSchemaVersion"),
  };
}

/**
 * Maps a work item.
 *
 * @param doc - `workItems` row.
 * @returns A `WorkItem`-shaped object.
 * Side effects: none.
 */
export function mapWorkItem(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "workItemId"),
    sessionId: str(doc, "sessionId"),
    personaId: str(doc, "personaId"),
    ...optString(doc, "planId"),
    obligationIds: doc.obligationIds,
    state: str(doc, "state"),
    snapshotVersion: requiredNum(doc, "snapshotVersion"),
    ...optString(doc, "idempotencyKey"),
    title: str(doc, "title"),
    createdAt: str(doc, "createdAt"),
    updatedAt: str(doc, "updatedAt"),
  });
}

/**
 * Maps an audit event.
 *
 * @param doc - `auditEvents` row.
 * @returns An `AuditEvent`-shaped object, including the chain hashes.
 * Side effects: none.
 */
export function mapAudit(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "auditEventId"),
    sessionId: str(doc, "sessionId"),
    timestamp: str(doc, "timestamp"),
    actor: str(doc, "actor"),
    eventType: str(doc, "eventType"),
    ...optString(doc, "workItemId"),
    allowed: flag(doc, "allowed"),
    reasonCode: str(doc, "reasonCode"),
    ...optString(doc, "beforeHash"),
    ...optString(doc, "afterHash"),
    delta: doc.delta,
    evidenceRefs: doc.evidenceRefs,
    ...optString(doc, "providerRunId"),
  });
}

function optNum(doc: Doc, key: string): Record<string, number> {
  const value = doc[key];
  if (value === undefined) return {};
  if (typeof value !== "number") throw new Error(`Expected ${key} to be a number.`);
  return { [key]: value };
}

function optString(doc: Doc, key: string): Record<string, string> {
  const value = optStr(doc, key);
  return value === undefined ? {} : { [key]: value };
}

function optBool(doc: Doc, key: string): Record<string, boolean> {
  const value = doc[key];
  if (value === undefined) return {};
  if (typeof value !== "boolean") throw new Error(`Expected ${key} to be a boolean.`);
  return { [key]: value };
}

function requiredNum(doc: Doc, key: string): number {
  const value = doc[key];
  if (typeof value !== "number") throw new Error(`Expected ${key} to be a number.`);
  return value;
}

function flag(doc: Doc, key: string): boolean {
  const value = doc[key];
  if (typeof value !== "boolean") throw new Error(`Expected ${key} to be a boolean.`);
  return value;
}
