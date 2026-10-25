/**
 * @module
 * Turns stored session rows into a paged activity feed.
 *
 * Titles are labels for event types that already exist. This module does not
 * invent a provider completion, and it does not write. Emails, prompts, and
 * `result.text` are dropped before a row can leave the server.
 */
import {
  activityEventSchema,
  type ActivityEvent,
  type ActivitySources,
  type ActivityTone,
  type AuditEvent,
  type ProviderRun,
} from "@/lib/contracts";

const PAGE_DEFAULT = 40;
const PAGE_MAX = 100;

const DROPPED_KEY =
  /text|email|prompt|secret|token|password|ssn|authorization|cookie|result|body|html|key/i;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

const SECRET =
  /(api[_-]?key|bearer\s+|sk-ant-|BEGIN [A-Z ]*PRIVATE|CONVEX_DEPLOY|sessionToken|sessionSecret)/i;

/**
 * One page of the feed, oldest first.
 * `nextCursor` is null when no later row remains.
 */
export interface ActivityPage {
  events: ActivityEvent[];
  nextCursor: string | null;
  snapshotVersion: number;
  /** True when `cursor` was set and did not match a row. The page is empty. */
  unknownCursor: boolean;
}

/**
 * Pages stored events.
 *
 * @param sources - Audit rows, provider runs, work items, and plan headers for one session.
 * @param options.limit - Page size. Values above 100 are capped. Missing uses 40.
 * @param options.cursor - `timestamp|id` of the last row already shown. An empty cursor starts at the oldest row.
 * @returns The page. Pending and failed runs stay pending or failed. A run is labeled completed only when its stored status is `completed`.
 * @throws When a row cannot satisfy the activity contract. The caller turns that into an error response.
 * Side effects: none.
 */
export function pageActivity(
  sources: ActivitySources,
  options: { limit?: number; cursor?: string | null } = {},
): ActivityPage {
  const limit = clampLimit(options.limit);
  const events = sources.audits.map((audit) => toEvent(audit, sources)).sort(byTimeThenId);
  const cursor = options.cursor ?? null;
  const start = indexAfter(events, cursor);
  if (cursor !== null && cursor.length > 0 && start === null) {
    return {
      events: [],
      nextCursor: null,
      snapshotVersion: sources.snapshotVersion,
      unknownCursor: true,
    };
  }
  const offset = start ?? 0;
  const slice = events.slice(offset, offset + limit);
  const more = offset + limit < events.length;
  const last = slice.at(-1);
  return {
    events: slice.map((event) => activityEventSchema.parse(event)),
    nextCursor: more && last ? cursorFor(last) : null,
    snapshotVersion: sources.snapshotVersion,
    unknownCursor: false,
  };
}

function toEvent(audit: AuditEvent, sources: ActivitySources): ActivityEvent {
  const run = audit.providerRunId
    ? sources.runs.find((row) => row.id === audit.providerRunId)
    : undefined;
  const work = audit.workItemId
    ? sources.workItems.find((row) => row.id === audit.workItemId)
    : undefined;
  const details = safeDetails(audit.delta);
  const plan = matchPlan(audit, details, work?.planId, sources);
  const presentation = present(audit, details, run);
  const snapshotVersion =
    plan?.snapshotVersion ?? snapshotVersionFrom(details, work?.snapshotVersion);
  const reference =
    run?.externalReference &&
    !SECRET.test(run.externalReference) &&
    !EMAIL.test(run.externalReference)
      ? run.externalReference
      : undefined;
  return {
    id: audit.id,
    timestamp: audit.timestamp,
    actor: audit.actor,
    eventType: audit.eventType,
    title: presentation.title,
    allowed: audit.allowed,
    reasonCode: audit.reasonCode,
    ...(plan ? { planId: plan.id, planVersion: plan.version } : {}),
    ...(snapshotVersion === undefined ? {} : { snapshotVersion }),
    ...(audit.workItemId ? { workItemId: audit.workItemId } : {}),
    ...(audit.providerRunId ? { providerRunId: audit.providerRunId } : {}),
    ...(reference ? { externalReference: reference } : {}),
    ...(run ? { providerStatus: run.status, provider: run.provider } : {}),
    tone: presentation.tone,
    details,
  };
}

function snapshotVersionFrom(
  details: ActivityEvent["details"],
  workVersion: number | undefined,
): number | undefined {
  const value = details.snapshotVersion;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  return workVersion;
}

function present(
  audit: AuditEvent,
  details: ActivityEvent["details"],
  run: ProviderRun | undefined,
): { title: string; tone: ActivityTone } {
  if (!audit.allowed) {
    if (audit.eventType === "work_transition_denied" && audit.reasonCode.startsWith("STALE_")) {
      return { title: "Gateway denied a stale plan", tone: "denied" };
    }
    if (audit.eventType === "work_transition_denied" || audit.eventType.endsWith("_denied")) {
      return { title: "Gateway denied", tone: "denied" };
    }
    return { title: titleFor(audit.eventType), tone: "denied" };
  }
  if (audit.eventType === "provider_run_started") {
    if (!run || run.status === "pending") {
      return {
        title: run?.provider === "creao" ? "CREAO run pending" : "Provider run started",
        tone: "pending",
      };
    }
    return {
      title: run.provider === "creao" ? "CREAO run requested" : "Provider run started",
      tone: "recorded",
    };
  }
  if (audit.eventType === "provider_run_finished") {
    const status = run?.status ?? (typeof details.status === "string" ? details.status : "");
    if (run?.provider === "creao" || details.provider === "creao") {
      if (status === "completed" && run?.status === "completed") {
        return { title: "CREAO run completed", tone: "recorded" };
      }
      if (status === "failed" || status === "timed_out") {
        return { title: "CREAO run failed", tone: "failed" };
      }
      return { title: "CREAO run pending", tone: "pending" };
    }
    if (status === "failed" || status === "timed_out") {
      return { title: "Provider run failed", tone: "failed" };
    }
    if (status === "completed" && run?.status === "completed") {
      return {
        title:
          run.provider === "nessie" && run.operation.toLowerCase().includes("transfer")
            ? "Nessie transfer confirmed"
            : "Provider run finished",
        tone: "recorded",
      };
    }
    return { title: "Provider run pending", tone: "pending" };
  }
  if (audit.eventType === "work_transition") {
    if (details.command === "approve") return { title: "User approved", tone: "recorded" };
    if (details.command === "reject") return { title: "Approval rejected", tone: "recorded" };
    if (details.command === "propose") return { title: "Approval requested", tone: "recorded" };
  }
  return { title: titleFor(audit.eventType), tone: "recorded" };
}

function titleFor(eventType: string): string {
  switch (eventType) {
    case "scenario_injected":
      return "Scenario changed";
    case "plans_invalidated":
      return "Forecast invalidated";
    case "plan_stored":
      return "Candidate generation stored";
    case "work_item_created":
      return "Approval requested";
    case "note_execution_withheld":
      return "Execution withheld";
    case "asset_policy_sale_denied":
      return "Sale denied by policy";
    case "session_created":
      return "Session created";
    case "seed_cloned":
      return "Seed cloned";
    case "session_reset":
      return "Session reset";
    default:
      return eventType.replaceAll("_", " ");
  }
}

function matchPlan(
  audit: AuditEvent,
  details: ActivityEvent["details"],
  workPlanId: string | undefined,
  sources: ActivitySources,
): ActivitySources["plans"][number] | undefined {
  const ids = [
    typeof details.planId === "string" ? details.planId : undefined,
    workPlanId,
    ...audit.evidenceRefs,
  ].filter((id): id is string => typeof id === "string");
  for (const id of ids) {
    const plan = sources.plans.find((row) => row.id === id);
    if (plan) return plan;
  }
  return undefined;
}

function safeDetails(delta: AuditEvent["delta"]): ActivityEvent["details"] {
  if (delta === undefined || typeof delta !== "object" || Array.isArray(delta)) return {};
  const details: ActivityEvent["details"] = {};
  for (const [key, value] of Object.entries(delta)) {
    if (DROPPED_KEY.test(key)) continue;
    if (typeof value === "string") {
      if (value.length === 0 || value.length > 240) continue;
      if (EMAIL.test(value) || SECRET.test(value)) continue;
      details[key] = value;
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      details[key] = value;
      continue;
    }
    if (typeof value === "boolean" || value === null) details[key] = value;
  }
  return details;
}

function byTimeThenId(left: ActivityEvent, right: ActivityEvent): number {
  if (left.timestamp < right.timestamp) return -1;
  if (left.timestamp > right.timestamp) return 1;
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

function cursorFor(event: ActivityEvent): string {
  return `${event.timestamp}|${event.id}`;
}

function indexAfter(events: readonly ActivityEvent[], cursor: string | null): number | null {
  if (cursor === null || cursor.length === 0) return 0;
  const split = cursor.indexOf("|");
  if (split <= 0) return null;
  const timestamp = cursor.slice(0, split);
  const id = cursor.slice(split + 1);
  const found = events.findIndex((event) => event.timestamp === timestamp && event.id === id);
  return found === -1 ? null : found + 1;
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit) || limit < 1) return PAGE_DEFAULT;
  return Math.min(limit, PAGE_MAX);
}
