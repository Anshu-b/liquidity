/**
 * @module
 * Work items and the legal transition graph.
 *
 * The graph is data. Convex mutations (Agent B) enforce it inside the same
 * transaction that appends an audit event. A client that imported
 * `isLegalWorkTransition` still cannot approve itself: the actor comes from
 * the trusted session, never from the request body.
 *
 * Propose is limited to `system` and `creao`. Claude may explain a plan and
 * may not propose, approve, or execute. Only `user` may approve, reject, or
 * cancel. Only `gateway` may execute.
 */
import { z } from "zod";
import { workStateSchema } from "@/lib/contracts/enums";
import type { Actor, WorkCommand, WorkState } from "@/lib/contracts/enums";
import { idSchema } from "@/lib/contracts/common";

/**
 * One legal edge of the work-item state machine.
 * `actor` is the only role allowed to take `command` from `from`.
 */
export interface WorkTransition {
  from: WorkState;
  command: WorkCommand;
  actor: Actor;
  to: WorkState;
}

/**
 * The transition graph from the plan, with the actor choices recorded in
 * `docs/DECISIONS.md` where the diagram names a role only in prose.
 * `replan` lands on `PROPOSED` and must store a new plan version. It does not
 * edit the rejected or failed history.
 */
export const LEGAL_WORK_TRANSITIONS: readonly WorkTransition[] = [
  { from: "NEW", command: "propose", actor: "system", to: "PROPOSED" },
  { from: "NEW", command: "propose", actor: "creao", to: "PROPOSED" },
  { from: "PROPOSED", command: "request_details", actor: "system", to: "NEEDS_INFO" },
  { from: "PROPOSED", command: "request_details", actor: "creao", to: "NEEDS_INFO" },
  { from: "NEEDS_INFO", command: "answer", actor: "user", to: "PROPOSED" },
  { from: "PROPOSED", command: "approve", actor: "user", to: "APPROVED" },
  { from: "APPROVED", command: "execute", actor: "gateway", to: "EXECUTING" },
  { from: "EXECUTING", command: "sandbox_provider_confirmed", actor: "gateway", to: "POSTED" },
  { from: "EXECUTING", command: "sandbox_provider_confirmed", actor: "provider", to: "POSTED" },
  { from: "EXECUTING", command: "error", actor: "gateway", to: "FAILED" },
  { from: "EXECUTING", command: "error", actor: "provider", to: "FAILED" },
  { from: "FAILED", command: "replan", actor: "system", to: "PROPOSED" },
  { from: "PROPOSED", command: "reject", actor: "user", to: "REJECTED" },
  { from: "REJECTED", command: "replan", actor: "system", to: "PROPOSED" },
  { from: "PROPOSED", command: "cancel", actor: "user", to: "CANCELLED" },
];

/**
 * Returns whether this actor may apply this command in this state.
 *
 * @param from - Current work-item state.
 * @param command - Requested command.
 * @param actor - Trusted actor. Do not pass a value from the browser body.
 * @returns True only for an edge in `LEGAL_WORK_TRANSITIONS`.
 * Side effects: none.
 */
export function isLegalWorkTransition(
  from: WorkState,
  command: WorkCommand,
  actor: Actor,
): boolean {
  return LEGAL_WORK_TRANSITIONS.some(
    (edge) => edge.from === from && edge.command === command && edge.actor === actor,
  );
}

/**
 * Looks up the destination state for a legal edge.
 *
 * @param from - Current state.
 * @param command - Requested command.
 * @param actor - Trusted actor.
 * @returns The destination state, or null when the edge is not legal.
 * Side effects: none.
 */
export function nextWorkState(
  from: WorkState,
  command: WorkCommand,
  actor: Actor,
): WorkState | null {
  const edge = LEGAL_WORK_TRANSITIONS.find(
    (candidate) =>
      candidate.from === from && candidate.command === command && candidate.actor === actor,
  );
  return edge ? edge.to : null;
}

/**
 * A permissioned unit of work: fund an obligation, recover a broken plan, or
 * record a denial. Rows are never deleted. Reversal is a later event.
 * `idempotencyKey` is set once a command is accepted. A second request with the
 * same key must return the original result and must not post twice.
 * `snapshotVersion` is the scenario version this item was computed against.
 * A mismatch is a stale write and must be rejected.
 */
export const workItemSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    personaId: idSchema,
    planId: idSchema.optional(),
    obligationIds: z.array(idSchema),
    state: workStateSchema,
    snapshotVersion: z.number().int().nonnegative(),
    idempotencyKey: z.string().min(1).optional(),
    title: z.string().min(1),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

/** See `workItemSchema`. */
export type WorkItem = z.infer<typeof workItemSchema>;
