import { describe, expect, it } from "vitest";
import { ACTORS, WORK_COMMANDS, WORK_STATES } from "@/lib/contracts/enums";
import type { Actor, WorkCommand, WorkState } from "@/lib/contracts/enums";
import { isLegalWorkTransition, LEGAL_WORK_TRANSITIONS, nextWorkState } from "@/lib/contracts/work";
import { decideWorkTransition, type TransitionInput } from "@/convex/lib/transitionGuard";

const base: TransitionInput = {
  from: "PROPOSED",
  command: "approve",
  actor: "user",
  origin: "gateway",
  expectedSnapshotVersion: 2,
  currentSnapshotVersion: 2,
  workItemSnapshotVersion: 2,
  idempotencyKey: "idem-key-01",
  replanPlanReady: true,
};

describe("decideWorkTransition", () => {
  it("matches LEGAL_WORK_TRANSITIONS for every state, command, and actor", () => {
    for (const from of WORK_STATES) {
      for (const command of WORK_COMMANDS) {
        for (const actor of ACTORS) {
          const decision = decideWorkTransition({
            ...base,
            from,
            command,
            actor,
            origin: "gateway",
          });
          const legal = isLegalWorkTransition(from, command, actor);
          if (legal) {
            expect(decision).toMatchObject({
              kind: "allow",
              to: nextWorkState(from, command, actor),
              actor,
            });
          } else {
            expect(decision.kind).toBe("deny");
          }
        }
      }
    }
    expect(LEGAL_WORK_TRANSITIONS.length).toBeGreaterThan(0);
    expect(ACTORS).toContain("claude");
  });

  it("denies claude on every command", () => {
    for (const from of WORK_STATES) {
      for (const command of WORK_COMMANDS) {
        const decision = decideWorkTransition({
          ...base,
          from,
          command,
          actor: "claude",
          origin: "gateway",
        });
        expect(decision).toMatchObject({ kind: "deny", reasonCode: "CLAUDE_CANNOT_ACT" });
      }
    }
  });

  it("forces a browser caller to user and rejects execute", () => {
    const execute = decideWorkTransition({
      ...base,
      from: "APPROVED",
      command: "execute",
      actor: "gateway",
      origin: "browser",
    });
    expect(execute).toMatchObject({ kind: "deny", reasonCode: "BROWSER_EXECUTE", actor: "user" });

    const approve = decideWorkTransition({
      ...base,
      from: "PROPOSED",
      command: "approve",
      actor: "gateway",
      origin: "browser",
    });
    expect(approve).toMatchObject({ kind: "allow", to: "APPROVED", actor: "user" });
  });

  it("denies a stale snapshot or a stale work item and does not advance state", () => {
    const stale = decideWorkTransition({ ...base, expectedSnapshotVersion: 1 });
    expect(stale).toMatchObject({
      kind: "deny",
      code: "STALE_VERSION",
      reasonCode: "STALE_VERSION",
    });
    const staleItem = decideWorkTransition({ ...base, workItemSnapshotVersion: 1 });
    expect(staleItem).toMatchObject({ kind: "deny", reasonCode: "STALE_WORK_ITEM" });
  });

  it("replays the same idempotency key even after the snapshot moves", () => {
    const replay = decideWorkTransition({
      ...base,
      expectedSnapshotVersion: 1,
      currentSnapshotVersion: 9,
      storedIdempotencyKey: "idem-key-01",
      storedCommand: "approve",
      storedAuditEventId: "aud_1",
      from: "APPROVED",
    });
    expect(replay).toEqual({ kind: "replay", state: "APPROVED", auditEventId: "aud_1" });
  });

  it("conflicts when the same key is reused for a different command", () => {
    const conflict = decideWorkTransition({
      ...base,
      command: "reject",
      storedIdempotencyKey: "idem-key-01",
      storedCommand: "approve",
    });
    expect(conflict).toMatchObject({ kind: "deny", reasonCode: "IDEMPOTENCY_CONFLICT" });
  });

  it("requires a live plan before replan", () => {
    const missing = decideWorkTransition({
      ...base,
      from: "FAILED",
      command: "replan",
      actor: "system",
      replanPlanReady: false,
    });
    expect(missing).toMatchObject({ kind: "deny", reasonCode: "REPLAN_REQUIRES_PLAN" });
    const ready = decideWorkTransition({
      ...base,
      from: "REJECTED",
      command: "replan",
      actor: "system",
      replanPlanReady: true,
    });
    expect(ready).toMatchObject({ kind: "allow", to: "PROPOSED" });
  });
});

describe("legal edges stay the contract graph", () => {
  it("covers the plan's commands", () => {
    const commands = new Set<WorkCommand>(LEGAL_WORK_TRANSITIONS.map((edge) => edge.command));
    expect([...commands].sort()).toEqual(
      [
        "answer",
        "approve",
        "cancel",
        "error",
        "execute",
        "propose",
        "reject",
        "replan",
        "request_details",
        "sandbox_provider_confirmed",
      ].sort(),
    );
    const states = new Set<WorkState>([
      ...LEGAL_WORK_TRANSITIONS.map((edge) => edge.from),
      ...LEGAL_WORK_TRANSITIONS.map((edge) => edge.to),
    ]);
    expect(states.has("CANCELLED")).toBe(true);
    expect(LEGAL_WORK_TRANSITIONS.some((edge) => edge.actor === ("claude" as Actor))).toBe(false);
  });
});
