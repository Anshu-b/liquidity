/**
 * @module
 * Recovery Investigator input and output.
 *
 * The app API accepts `{"inputs":{"incident":"<text>"}}`. The text is a JSON
 * string of flat packet fields. `result.text` is itself a JSON string
 * `{"response":"..."}`, and `response` must be the proposal JSON below.
 * A completed HTTP status with any other text is not a recovery.
 */
import { z } from "zod";
import type { CreaoIncidentPacket } from "@/lib/contracts";
import { idSchema } from "@/lib/contracts";
import { looksLikeSecret } from "@/lib/providers/redact";

/** Shown on the handle when a completed run is not a recovery proposal. */
export const CREAO_CONTENT_FALLBACK =
  "degraded: CREAO completed without a Recovery Investigator proposal";

const recoveryProposalSchema = z
  .object({
    failureCause: z.string().trim().min(1),
    comparison: z.string().trim().min(1),
    proposal: z.string().trim().min(1),
    evidence: z.array(z.string().trim().min(1)).min(1),
    nextQuestion: z.string().trim().min(1),
    proposedCandidateId: z.union([z.string().trim().min(1), z.null()]).optional(),
  })
  .strict();

/** Proposal fields copied onto a live CREAO handle. */
export interface RecoveryProposal {
  failureCause: string;
  comparison: string;
  proposal: string;
  evidence: string[];
  nextQuestion: string;
  proposedCandidateId?: string;
  analysis: string;
}

/**
 * @param packet - Minimized incident. Arrays are flattened to strings.
 * @returns The POST body. `inputs` is an object; `incident` is one JSON string.
 * Side effects: none.
 */
export function incidentRequestBody(packet: CreaoIncidentPacket): {
  inputs: { incident: string };
} {
  const incident = JSON.stringify({
    workItemId: packet.workItemId,
    snapshotVersion: String(packet.snapshotVersion),
    beforePlanSummary: packet.beforePlanSummary,
    afterPlanSummary: packet.afterPlanSummary,
    infeasibilityReasons: packet.infeasibilityReasons.join("\n"),
    approvedCandidateIds: packet.approvedCandidateIds.join("\n"),
    allowedActions: packet.allowedActions.join("\n"),
  });
  return { inputs: { incident } };
}

/**
 * Reads a Recovery Investigator proposal from `result.text`.
 *
 * @param text - `result.text`. Parsed once as `{"response":"..."}`, then `response` is parsed as JSON.
 * @param packet - Incident used to accept `proposedCandidateId`, or null after a process restart.
 * @returns The proposal, or a failure that must not be shown as a completed sponsor run.
 * Side effects: none. `result.chatText` is ignored.
 */
export function readRecoveryProposal(
  text: string | undefined,
  packet: CreaoIncidentPacket | null,
): { ok: true; proposal: RecoveryProposal } | { ok: false; reason: string } {
  const unwrapped = unwrapResponse(text);
  if (!unwrapped.ok) return unwrapped;
  const parsed = recoveryProposalSchema.safeParse(unwrapped.value);
  if (!parsed.success) return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  const value = parsed.data;
  const joined = [
    value.failureCause,
    value.comparison,
    value.proposal,
    value.nextQuestion,
    ...value.evidence,
  ].join("\n");
  if (looksLikeSecret(joined)) return { ok: false, reason: CREAO_CONTENT_FALLBACK };

  let proposedCandidateId: string | undefined;
  if (typeof value.proposedCandidateId === "string") {
    const allowed = packet?.approvedCandidateIds.includes(value.proposedCandidateId) ?? false;
    if (!allowed || !idSchema.safeParse(value.proposedCandidateId).success) {
      if (packet) return { ok: false, reason: CREAO_CONTENT_FALLBACK };
    } else {
      proposedCandidateId = value.proposedCandidateId;
    }
  }

  const analysis = [
    `Failure: ${value.failureCause}`,
    `Comparison: ${value.comparison}`,
    `Proposal: ${value.proposal}`,
    `Next question: ${value.nextQuestion}`,
  ]
    .join(" ")
    .slice(0, 2_000);

  return {
    ok: true,
    proposal: {
      failureCause: value.failureCause,
      comparison: value.comparison,
      proposal: value.proposal,
      evidence: value.evidence,
      nextQuestion: value.nextQuestion,
      ...(proposedCandidateId ? { proposedCandidateId } : {}),
      analysis,
    },
  };
}

/**
 * @param text - Raw `result.text`.
 * @returns The inner JSON value.
 * Side effects: none.
 */
function unwrapResponse(
  text: string | undefined,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (!text || text.trim().length === 0) return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  let once: unknown;
  try {
    once = JSON.parse(text);
  } catch {
    return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  }
  if (!once || typeof once !== "object" || !("response" in once)) {
    return { ok: true, value: once };
  }
  const response = (once as { response: unknown }).response;
  if (typeof response !== "string") return { ok: true, value: response };
  try {
    return { ok: true, value: JSON.parse(response) };
  } catch {
    return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  }
}
