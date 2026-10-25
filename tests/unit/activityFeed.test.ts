/**
 * @module
 * T10 and T11. The feed is a pure read of stored rows, and CREAO status is not invented.
 */
import { describe, expect, it } from "vitest";
import {
  activitySourcesSchema,
  auditEventSchema,
  providerRunSchema,
  type ActivitySources,
} from "@/lib/contracts";
import { pageActivity } from "@/app/api/_lib/activityFeed";
import { nextReplayIndex, visibleReplayEvents } from "@/components/demo/activity/replay";

describe("T10 activity replay", () => {
  it("pages stored audits without adding events and drops emails and result text", () => {
    const sources = sourcesWith([
      audit({
        id: "audit-b",
        timestamp: "2026-10-24T00:00:02.000Z",
        eventType: "work_transition",
        actor: "user",
        reasonCode: "TRANSITION_ACCEPTED",
        delta: { command: "reject", email: "person@example.com", result: { text: "hidden prose" } },
      }),
      audit({
        id: "audit-a",
        timestamp: "2026-10-24T00:00:01.000Z",
        eventType: "scenario_injected",
        actor: "user",
        reasonCode: "PAYROLL_DELAYED",
        delta: { snapshotVersion: 2 },
      }),
    ]);
    const first = pageActivity(sources, { limit: 1 });
    const second = pageActivity(sources, { limit: 1, cursor: first.nextCursor });
    expect(first.events.map((event) => event.id)).toEqual(["audit-a"]);
    expect(first.events[0]?.title).toBe("Scenario changed");
    expect(first.events[0]?.eventType).toBe("scenario_injected");
    expect(first.events[0]?.snapshotVersion).toBe(2);
    expect(second.events.map((event) => event.id)).toEqual(["audit-b"]);
    expect(second.events[0]?.title).toBe("Approval rejected");
    expect(second.nextCursor).toBeNull();
    const serialized = JSON.stringify(second);
    expect(serialized).not.toContain("person@example.com");
    expect(serialized).not.toContain("hidden prose");
    expect(serialized).not.toContain("result.text");
    expect(
      pageActivity(sources, { cursor: "2026-10-24T00:00:09.000Z|missing" }).unknownCursor,
    ).toBe(true);
    const played = ["audit-a", "audit-b"];
    expect(visibleReplayEvents(played, -1)).toEqual([]);
    expect(visibleReplayEvents(played, 0)).toEqual(["audit-a"]);
    expect(nextReplayIndex(played.length, 1)).toBe(1);
    expect(played).toEqual(["audit-a", "audit-b"]);
  });
});

describe("T11 CREAO pending and failure", () => {
  it("keeps a pending run pending and a failed run failed", () => {
    const pending = pageActivity(
      sourcesWith(
        [
          audit({
            id: "audit-creao",
            timestamp: "2026-10-24T00:00:03.000Z",
            eventType: "provider_run_started",
            actor: "gateway",
            reasonCode: "PROVIDER_RUN_STARTED",
            providerRunId: "run-creao",
          }),
        ],
        [
          providerRunSchema.parse({
            id: "run-creao",
            sessionId: "session-1",
            provider: "creao",
            operation: "startRecovery",
            requestId: "req_creao_pending",
            status: "pending",
            startedAt: "2026-10-24T00:00:03.000Z",
          }),
        ],
      ),
    );
    expect(pending.events[0]?.title).toBe("CREAO run pending");
    expect(pending.events[0]?.tone).toBe("pending");
    expect(pending.events[0]?.providerStatus).toBe("pending");
    expect(pending.events[0]?.externalReference).toBeUndefined();
    expect(pending.events.some((event) => event.title === "CREAO run completed")).toBe(false);

    const failed = pageActivity(
      sourcesWith(
        [
          audit({
            id: "audit-creao-start",
            timestamp: "2026-10-24T00:00:03.000Z",
            eventType: "provider_run_started",
            actor: "gateway",
            reasonCode: "PROVIDER_RUN_STARTED",
            providerRunId: "run-creao",
          }),
          audit({
            id: "audit-creao-fail",
            timestamp: "2026-10-24T00:00:04.000Z",
            eventType: "provider_run_finished",
            actor: "gateway",
            reasonCode: "PROVIDER_RUN_FINISHED",
            providerRunId: "run-creao",
            delta: { status: "failed", text: "do not keep this prose" },
          }),
        ],
        [
          providerRunSchema.parse({
            id: "run-creao",
            sessionId: "session-1",
            provider: "creao",
            operation: "startRecovery",
            requestId: "req_creao_failed",
            status: "failed",
            startedAt: "2026-10-24T00:00:03.000Z",
            finishedAt: "2026-10-24T00:00:04.000Z",
            externalReference: "creao-run-activity-1",
            errorCode: "CREAO_FAILED",
          }),
        ],
      ),
    );
    const finish = failed.events.find((event) => event.id === "audit-creao-fail");
    expect(finish?.title).toBe("CREAO run failed");
    expect(finish?.tone).toBe("failed");
    expect(finish?.providerStatus).toBe("failed");
    expect(finish?.externalReference).toBe("creao-run-activity-1");
    expect(failed.events.some((event) => event.title === "CREAO run completed")).toBe(false);
    expect(JSON.stringify(failed)).not.toContain("do not keep this prose");
  });
});

function sourcesWith(
  audits: ActivitySources["audits"],
  runs: ActivitySources["runs"] = [],
): ActivitySources {
  return activitySourcesSchema.parse({
    audits,
    runs,
    workItems: [],
    plans: [],
    snapshotVersion: 2,
  });
}

function audit(input: {
  id: string;
  timestamp: string;
  eventType: string;
  actor: "user" | "gateway" | "system" | "creao";
  reasonCode: string;
  providerRunId?: string;
  delta?: Record<string, unknown>;
}): ActivitySources["audits"][number] {
  return auditEventSchema.parse({
    id: input.id,
    sessionId: "session-1",
    timestamp: input.timestamp,
    actor: input.actor,
    eventType: input.eventType,
    allowed: true,
    reasonCode: input.reasonCode,
    evidenceRefs: [],
    ...(input.providerRunId ? { providerRunId: input.providerRunId } : {}),
    ...(input.delta ? { delta: input.delta } : {}),
  });
}
