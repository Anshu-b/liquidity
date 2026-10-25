/**
 * @module
 * Read-only activity sources for one session.
 *
 * The query loads audit events, provider runs, work items, and plan headers.
 * It does not append a row, finish a run, or transition a work item.
 * Plan actions and explanation text are not returned. Provider bodies are not
 * stored here, and this query does not add them.
 */

import { queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { authenticate } from "./auth";
import { collectByIndex, database } from "./lib/db";
import { omitUndefined, optStr, str, num, type Doc } from "./lib/values";
import { mapAudit } from "./view";

/**
 * Loads the rows `GET /api/activity` pages.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret. It is checked and not returned.
 * @returns Audits, runs, work items, plan headers, and the snapshot counter.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const listActivitySources = queryGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    const db = database(ctx);
    const sessionId = auth.session.sessionId;
    const [audits, runs, workItems, plans] = await Promise.all([
      collectByIndex(db, "auditEvents", "by_session_and_timestamp", { sessionId }),
      collectByIndex(db, "providerRuns", "by_session_and_provider", { sessionId }),
      collectByIndex(db, "workItems", "by_session_and_state", { sessionId }),
      collectByIndex(db, "plans", "by_session_and_version", { sessionId }),
    ]);
    return {
      audits: audits.map(mapAudit),
      runs: runs.map(mapRun),
      workItems: workItems.map(mapWork),
      plans: plans.map(mapPlan),
      snapshotVersion: auth.session.snapshotVersion,
    };
  },
});

function mapRun(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "providerRunId"),
    sessionId: str(doc, "sessionId"),
    provider: str(doc, "provider"),
    operation: str(doc, "operation"),
    requestId: str(doc, "requestId"),
    status: str(doc, "status"),
    startedAt: str(doc, "startedAt"),
    finishedAt: optStr(doc, "finishedAt"),
    externalReference: optStr(doc, "externalReference"),
    errorCode: optStr(doc, "errorCode"),
  });
}

function mapWork(doc: Doc): Record<string, unknown> {
  return omitUndefined({
    id: str(doc, "workItemId"),
    planId: optStr(doc, "planId"),
    state: str(doc, "state"),
    snapshotVersion: num(doc, "snapshotVersion"),
    title: str(doc, "title"),
  });
}

function mapPlan(doc: Doc): Record<string, unknown> {
  return {
    id: str(doc, "planId"),
    version: num(doc, "version"),
    snapshotVersion: num(doc, "snapshotVersion"),
    status: str(doc, "status"),
    invalidated: doc.invalidated === true,
    selected: doc.selected === true,
  };
}
