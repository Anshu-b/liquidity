/**
 * @module
 * Public audit append and the reactive audit read.
 * System events are written by the other mutations. This append only accepts
 * a `note_` event from the user, so a client cannot forge a transition record.
 * The hash chain still covers the note.
 */

import { mutationGeneric, queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { appendAudit, mutationAuth } from "./auditWrite";
import { authenticate } from "./auth";
import { verifyAuditChain, type LinkedAuditEvent } from "./lib/auditChain";
import { collectByIndex, database } from "./lib/db";
import { deny } from "./lib/outcome";
import { containsSecret } from "./lib/sanitize";
import { optStr, str, type Doc } from "./lib/values";
import { mapAudit } from "./view";

const NOTE_EVENT = /^note_[a-z0-9_]{1,60}$/;

/**
 * Appends a user note to the audit chain.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @param eventType - Must match `note_` plus lowercase words. Reserved system types are rejected.
 * @param reasonCode - Short stable token stored on the row.
 * @param evidenceRefs - Ids of plans, forecasts, or runs. Not document bodies.
 * @param workItemId - Optional work item in this session.
 * @returns The new audit id, or a denial. A secret-shaped field is refused and not stored.
 * Side effects on success: one `auditEvents` row and a new `auditHead`.
 */
export const appendAuditEvent = mutationGeneric({
  args: {
    sessionId: v.string(),
    sessionToken: v.string(),
    eventType: v.string(),
    reasonCode: v.string(),
    evidenceRefs: v.array(v.string()),
    workItemId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const nowMs = Date.now();
    const auth = await mutationAuth(ctx, args.sessionId, args.sessionToken, nowMs);
    if (!auth.ok) return auth;
    if (
      !NOTE_EVENT.test(args.eventType) ||
      containsSecret(args.reasonCode) ||
      args.evidenceRefs.some((ref) => containsSecret(ref))
    ) {
      return deny(
        "INVALID_INPUT",
        "Audit notes must use a note_ event type and contain no secrets.",
      );
    }
    if (args.reasonCode.length < 1 || args.reasonCode.length > 80) {
      return deny("INVALID_INPUT", "Reason code length is not allowed.");
    }
    if (args.workItemId !== undefined) {
      const item = await collectByIndex(database(ctx), "workItems", "by_session_and_work_item", {
        sessionId: auth.session.sessionId,
        workItemId: args.workItemId,
      });
      if (item.length === 0) return deny("INVALID_INPUT", "Work item is not in this session.");
    }
    const audit = await appendAudit(
      ctx,
      auth.session,
      {
        actor: "user",
        eventType: args.eventType,
        allowed: true,
        reasonCode: args.reasonCode,
        workItemId: args.workItemId,
        evidenceRefs: args.evidenceRefs,
      },
      nowMs,
    );
    return { ok: true as const, auditEventId: audit.auditEventId };
  },
});

/**
 * Lists audit events for the session, oldest first, and reports whether the chain verifies.
 * Subscribers rerun when a transition, denial, plan store, or note appends a row.
 *
 * @param sessionId - Owning session.
 * @param sessionToken - Secret.
 * @returns Events in chain order and `chainIntact`.
 * @throws ConvexError `UNAUTHENTICATED` when the token does not match.
 * Side effects: none.
 */
export const listAuditEvents = queryGeneric({
  args: { sessionId: v.string(), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const auth = await authenticate(ctx, args.sessionId, args.sessionToken, Date.now());
    if (!auth.ok) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: auth.message });
    }
    const rows = await collectByIndex(database(ctx), "auditEvents", "by_session_and_timestamp", {
      sessionId: auth.session.sessionId,
    });
    const chain = await verifyAuditChain(auth.session.sessionId, rows.map(linkedAudit));
    return { events: rows.map(mapAudit), chainIntact: chain.ok };
  },
});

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
    ...(typeof delta === "object" && delta !== null && !Array.isArray(delta)
      ? { delta: delta as Record<string, unknown> }
      : {}),
  };
}
