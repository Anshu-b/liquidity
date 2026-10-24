/**
 * @module
 * Decides a work-item transition before any row is patched.
 *
 * The legal edges come from `LEGAL_WORK_TRANSITIONS` via `nextWorkState`.
 * This module does not copy that graph. A browser-origin call is forced to
 * the `user` actor, so a caller cannot pass `actor: "gateway"` from the browser.
 * Gateway-origin calls are how the Next handler records system, CREAO, gateway,
 * and provider steps. Claude is never an actor on the graph.
 */

import type { Actor, WorkCommand, WorkState } from "../../lib/contracts/enums";
import { isLegalWorkTransition, nextWorkState } from "../../lib/contracts/work";
import { compareSnapshotVersion } from "./versionGuard";

/** Who is calling the mutation. Browser calls cannot execute. */
export type CallerOrigin = "browser" | "gateway";

/** Inputs the mutation has already loaded. No I/O happens in the decision. */
export interface TransitionInput {
  from: WorkState;
  command: WorkCommand;
  /** Ignored when `origin` is `browser`. Browser calls act as `user`. */
  actor: Actor;
  origin: CallerOrigin;
  expectedSnapshotVersion: number;
  currentSnapshotVersion: number;
  workItemSnapshotVersion: number;
  idempotencyKey: string;
  storedIdempotencyKey?: string;
  storedCommand?: WorkCommand;
  storedAuditEventId?: string;
  /** True when `replan` names a non-invalidated plan in this session. */
  replanPlanReady: boolean;
}

/** What the mutation should commit. `deny` still appends an audit row. */
export type TransitionDecision =
  | { kind: "replay"; state: WorkState; auditEventId: string | null }
  | {
      kind: "deny";
      code: "STALE_VERSION" | "FORBIDDEN" | "INVALID_INPUT";
      reasonCode: string;
      actor: Actor;
    }
  | { kind: "allow"; to: WorkState; actor: Actor; reasonCode: "TRANSITION_ACCEPTED" };

/**
 * Chooses replay, denial, or the next state.
 *
 * Replay of the same idempotency key and command returns the stored result
 * even when the snapshot counter has since moved. A different command with
 * that key is a conflict. Every other denial leaves the work item unchanged.
 * The caller still writes an audit row for `deny`.
 *
 * @param input - Trusted session fields plus the command.
 * @returns The decision. Does not write.
 * Side effects: none.
 */
export function decideWorkTransition(input: TransitionInput): TransitionDecision {
  const actor: Actor = input.origin === "browser" ? "user" : input.actor;

  if (
    input.storedIdempotencyKey !== undefined &&
    input.storedIdempotencyKey === input.idempotencyKey
  ) {
    if (input.storedCommand === input.command) {
      return {
        kind: "replay",
        state: input.from,
        auditEventId: input.storedAuditEventId ?? null,
      };
    }
    return { kind: "deny", code: "INVALID_INPUT", reasonCode: "IDEMPOTENCY_CONFLICT", actor };
  }

  const version = compareSnapshotVersion(
    input.currentSnapshotVersion,
    input.expectedSnapshotVersion,
  );
  if (!version.ok) {
    return { kind: "deny", code: "STALE_VERSION", reasonCode: "STALE_VERSION", actor };
  }
  if (input.workItemSnapshotVersion !== input.currentSnapshotVersion) {
    return { kind: "deny", code: "STALE_VERSION", reasonCode: "STALE_WORK_ITEM", actor };
  }

  if (input.origin === "browser" && input.command === "execute") {
    return { kind: "deny", code: "FORBIDDEN", reasonCode: "BROWSER_EXECUTE", actor };
  }
  if (actor === "claude") {
    return { kind: "deny", code: "FORBIDDEN", reasonCode: "CLAUDE_CANNOT_ACT", actor };
  }
  if (input.command === "replan" && !input.replanPlanReady) {
    return { kind: "deny", code: "INVALID_INPUT", reasonCode: "REPLAN_REQUIRES_PLAN", actor };
  }

  const to = nextWorkState(input.from, input.command, actor);
  if (to === null || !isLegalWorkTransition(input.from, input.command, actor)) {
    return { kind: "deny", code: "FORBIDDEN", reasonCode: "ILLEGAL_TRANSITION", actor };
  }
  return { kind: "allow", to, actor, reasonCode: "TRANSITION_ACCEPTED" };
}
