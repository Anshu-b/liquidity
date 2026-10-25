/**
 * @module
 * Session-scoped workspace read.
 *
 * This is a Convex query. A client that subscribes with `useQuery` or
 * `ConvexClient.onUpdate` reruns it when a plan, work item, audit row, or
 * seed row in this session changes. There is no poll interval. The token is
 * an argument. A different session's token cannot read these rows.
 */

import { queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { authenticate, type SessionRecord } from "./auth";
import { verifyAuditChain, type LinkedAuditEvent } from "./lib/auditChain";
import { collectByIndex, database } from "./lib/db";
import { deriveProviderStatus, PRIMARY_PROVIDERS, type RunStatus } from "./lib/providerRun";
import { num, optStr, str, type Doc } from "./lib/values";
import { mapAssetPolicyRows } from "./assetPolicies";
import {
  mapAccount,
  mapAudit,
  mapFacility,
  mapHolding,
  mapInflow,
  mapObligation,
  mapPlan,
  mapPolicy,
  mapProperty,
  mapTransaction,
  mapWorkItem,
} from "./view";

/**
 * Reads one session's workspace after the caller has already authenticated.
 *
 * @param ctx - Convex context. Only the database is used.
 * @param session - Authenticated session. The secret is not an argument.
 * @returns The same document `getWorkspaceSnapshot` returns. Cents stay integers.
 * @throws When the session has no persona or policy row.
 * Side effects: none.
 */
export async function loadWorkspaceSnapshot(ctx: { db: unknown }, session: SessionRecord) {
  const db = database(ctx);
  const sessionId = session.sessionId;
  const [
    personas,
    accounts,
    holdings,
    properties,
    obligations,
    inflows,
    policies,
    transactions,
    facilities,
    plans,
    workItems,
    auditRows,
    scenarioRows,
    runs,
    assetPolicyRows,
  ] = await Promise.all([
    collectByIndex(db, "personas", "by_session", { sessionId }),
    collectByIndex(db, "accounts", "by_session_and_persona", { sessionId }),
    collectByIndex(db, "holdings", "by_session_and_account", { sessionId }),
    collectByIndex(db, "properties", "by_session_and_persona", { sessionId }),
    collectByIndex(db, "obligations", "by_session_and_due_date", { sessionId }),
    collectByIndex(db, "inflows", "by_session_and_date", { sessionId }),
    collectByIndex(db, "policies", "by_session", { sessionId }),
    collectByIndex(db, "transactions", "by_session_and_date", { sessionId }),
    collectByIndex(db, "hypotheticalFacilities", "by_session", { sessionId }),
    collectByIndex(db, "plans", "by_session_and_snapshot", { sessionId }),
    collectByIndex(db, "workItems", "by_session_and_state", { sessionId }),
    collectByIndex(db, "auditEvents", "by_session_and_timestamp", { sessionId }),
    collectByIndex(db, "scenarioEvents", "by_session", { sessionId }),
    collectByIndex(db, "providerRuns", "by_session_and_provider", { sessionId }),
    collectByIndex(db, "assetPolicies", "by_session", { sessionId }),
  ]);
  const persona = personas[0];
  const policy = policies[0];
  if (persona === undefined || policy === undefined) {
    throw new Error("Session is missing its persona or policy row.");
  }
  const current = selectCurrentPlan(plans, session.snapshotVersion);
  const audits = auditRows.map(mapAudit);
  const chain = await verifyAuditChain(sessionId, auditRows.map(linkedAudit));
  return {
    persona: {
      id: session.personaId,
      displayName: str(persona, "displayName"),
      scenarioLabel: str(persona, "scenarioLabel"),
      asOfDate: str(persona, "asOfDate"),
      fictional: true as const,
    },
    accounts: accounts.map(mapAccount),
    holdings: holdings.map(mapHolding),
    properties: properties.map(mapProperty),
    obligations: obligations.map(mapObligation),
    inflows: inflows.map(mapInflow),
    policies: mapPolicy(policy),
    transactions: transactions.map(mapTransaction),
    hypotheticalFacilities: facilities.map(mapFacility),
    forecast: current === undefined ? [] : forecastOf(current),
    currentPlan: current === undefined ? null : mapPlan(current),
    workItems: workItems.map(mapWorkItem),
    auditEvents: audits,
    scenarioEvents: scenarioRows.map((row) => ({
      id: str(row, "eventId"),
      event: str(row, "event"),
      snapshotVersion: num(row, "snapshotVersion"),
      insertedAt: str(row, "insertedAt"),
    })),
    snapshotVersion: session.snapshotVersion,
    assetPolicies: mapAssetPolicyRows(assetPolicyRows),
    providerStatuses: PRIMARY_PROVIDERS.map((provider) =>
      deriveProviderStatus(
        provider,
        runs
          .filter((row) => row.provider === provider)
          .map((row) => ({
            status: str(row, "status") as RunStatus,
            startedAt: str(row, "startedAt"),
            finishedAt: optStr(row, "finishedAt"),
          })),
      ),
    ),
    auditChainIntact: chain.ok,
  };
}

/**
 * Returns the workspace the Next handler maps onto `workspaceSnapshotSchema`.
 *
 * @param sessionId - Session id.
 * @param sessionToken - Secret. Checked against `secretHash` before any other read.
 * @returns Persona, seed rows, the selected plan for the current snapshot, work items,
 * audit events, scenario events, provider statuses, and whether the audit chain verifies.
 * Forecast cents are the integers stored on the selected plan, or an empty array.
 * @throws ConvexError `UNAUTHENTICATED` when the token is missing, wrong, or expired.
 * @throws When the session has no persona or policy row. Create always writes both.
 * Side effects: none.
 */
export const getWorkspaceSnapshot = queryGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    return loadWorkspaceSnapshot(ctx, auth.session);
  },
});

function selectCurrentPlan(plans: Doc[], snapshotVersion: number): Doc | undefined {
  const matches = plans.filter(
    (plan) =>
      plan.selected === true &&
      plan.invalidated !== true &&
      plan.snapshotVersion === snapshotVersion,
  );
  matches.sort((left, right) => {
    const versionDelta = num(left, "version") - num(right, "version");
    if (versionDelta !== 0) return versionDelta;
    return str(left, "planId") < str(right, "planId") ? -1 : 1;
  });
  return matches[matches.length - 1];
}

function forecastOf(plan: Doc): Array<Record<string, unknown>> {
  const forecast = plan.forecast;
  if (!Array.isArray(forecast)) return [];
  return forecast.filter(
    (day): day is Record<string, unknown> =>
      typeof day === "object" && day !== null && !Array.isArray(day),
  );
}

function linkedAudit(doc: Doc): LinkedAuditEvent {
  const delta = doc.delta;
  return {
    sessionId: str(doc, "sessionId"),
    auditEventId: str(doc, "auditEventId"),
    timestamp: str(doc, "timestamp"),
    actor: str(doc, "actor"),
    eventType: str(doc, "eventType"),
    allowed: doc.allowed === true,
    reasonCode: str(doc, "reasonCode"),
    evidenceRefs: Array.isArray(doc.evidenceRefs)
      ? doc.evidenceRefs.filter((item) => typeof item === "string")
      : [],
    beforeHash: str(doc, "beforeHash"),
    afterHash: str(doc, "afterHash"),
    ...(optStr(doc, "workItemId") === undefined ? {} : { workItemId: optStr(doc, "workItemId") }),
    ...(optStr(doc, "providerRunId") === undefined
      ? {}
      : { providerRunId: optStr(doc, "providerRunId") }),
    ...(delta !== undefined && typeof delta === "object" && delta !== null && !Array.isArray(delta)
      ? { delta: delta as Record<string, unknown> }
      : {}),
  };
}
