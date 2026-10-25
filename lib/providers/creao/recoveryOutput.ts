/**
 * @module
 * Recovery Investigator input and output.
 *
 * The app API accepts `{"inputs":{"incident":"<text>"}}`. The text is a JSON
 * string of flat packet fields. A finished run stores the six-key proposal in
 * a JSON artifact. The name is not fixed. `result.text` is run metadata and
 * is only parsed for a six-field object, including `{"response":"<json>"}`,
 * a code fence, or a nest under `result` or `output`. `result.chatText` is
 * prose. A completed body that is not this proposal is not a recovery.
 * Operator email and `result.text` are never copied out.
 */
import { z } from "zod";
import type { CreaoIncidentPacket, RecommendationSource } from "@/lib/contracts";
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
  /** Id to show. The engine's top approved id when CREAO did not name one. */
  recommendedCandidateId?: string;
  /** `creao` when the id is CREAO's. `engine` when the app filled it. */
  recommendationSource?: RecommendationSource;
  /** Set when `proposedCandidateId` was dropped. The rest of the proposal is kept. */
  warnings?: string[];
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

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/**
 * Reads a Recovery Investigator proposal from `result.text`.
 *
 * @param text - `result.text`. A bare object, `{"response":"..."}`, a code fence,
 *   or a nest under `result` or `output` can hold the six fields. The raw text is not returned.
 * @param packet - Incident used to accept `proposedCandidateId`, or null after a process restart.
 * @returns The proposal, or a failure that must not be shown as a completed sponsor run.
 * Side effects: none.
 */
export function readRecoveryProposal(
  text: string | undefined,
  packet: CreaoIncidentPacket | null,
): { ok: true; proposal: RecoveryProposal } | { ok: false; reason: string } {
  if (!text || text.trim().length === 0) return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  return candidateFrom(text, packet);
}

/**
 * Parses artifact or result text that may be fenced.
 *
 * @param text - Body text. A code fence is stripped before JSON.parse.
 * @returns The JSON value, or null when the text is empty or not JSON.
 *   This does not check the six-field schema and does not log the text.
 * Side effects: none.
 */
export function parseProposalDocument(text: string): unknown | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  const direct = parseJson(trimmed);
  if (direct !== undefined) return direct;
  for (const body of fenceBodies(trimmed)) {
    const parsed = parseJson(body) ?? firstJsonObject(body);
    if (parsed !== undefined) return parsed;
  }
  const embedded = firstJsonObject(trimmed);
  return embedded === undefined ? null : embedded;
}

/**
 * Labels the candidate the panel should show.
 *
 * @param proposedCandidateId - CREAO's id after it was checked against `approvedCandidateIds`.
 *   Undefined when CREAO sent null, omitted the id, or named one that was dropped.
 * @param approvedCandidateIds - Ranked engine ids, winner first. May be empty.
 * @returns `creao` when CREAO named an approved id. `engine` names the first approved id
 *   when CREAO did not. That engine id is not a CREAO proposal. Empty when neither exists.
 * Side effects: none.
 */
export function labelCandidateRecommendation(
  proposedCandidateId: string | undefined,
  approvedCandidateIds: readonly string[],
): {
  recommendedCandidateId?: string;
  recommendationSource?: RecommendationSource;
} {
  if (proposedCandidateId) {
    return { recommendedCandidateId: proposedCandidateId, recommendationSource: "creao" };
  }
  const top = approvedCandidateIds.find((id) => idSchema.safeParse(id).success);
  if (!top) return {};
  return { recommendedCandidateId: top, recommendationSource: "engine" };
}

/**
 * Reads a proposal from a completed run.
 *
 * Tries the JSON artifact body, then `result.text`, then the first JSON object
 * in `result.chatText`. The first value that passes the strict schema wins.
 *
 * @param input - Artifact JSON and the two result strings. `text` is not copied into the result.
 * @param packet - Incident used to accept `proposedCandidateId`, or null after a process restart.
 * @returns The proposal, or a failure that must not be shown as a completed sponsor run.
 * Side effects: none.
 */
export function readRecoveryProposalFromRun(
  input: { artifact?: unknown; text?: string; chatText?: string },
  packet: CreaoIncidentPacket | null,
): { ok: true; proposal: RecoveryProposal } | { ok: false; reason: string } {
  const candidates: unknown[] = [];
  if (input.artifact !== undefined && input.artifact !== null) candidates.push(input.artifact);
  if (typeof input.text === "string") candidates.push(input.text);
  for (const value of chatJsonValues(input.chatText)) candidates.push(value);
  for (const candidate of candidates) {
    const parsed = candidateFrom(candidate, packet);
    if (parsed.ok) return parsed;
  }
  return { ok: false, reason: CREAO_CONTENT_FALLBACK };
}

/**
 * @param value - A parsed proposal object.
 * @param packet - Incident used to accept `proposedCandidateId`, or null.
 * @returns The proposal, or a content failure. A candidate id outside
 *   `approvedCandidateIds` is omitted and named in `warnings`. The other fields stay.
 *   Raw metadata is not copied.
 * Side effects: none.
 */
function acceptProposal(
  value: unknown,
  packet: CreaoIncidentPacket | null,
): { ok: true; proposal: RecoveryProposal } | { ok: false; reason: string } {
  const parsed = recoveryProposalSchema.safeParse(value);
  if (!parsed.success) return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  const fields = parsed.data;
  const joined = [
    fields.failureCause,
    fields.comparison,
    fields.proposal,
    fields.nextQuestion,
    fields.proposedCandidateId ?? "",
    ...fields.evidence,
  ].join("\n");
  if (looksLikeSecret(joined) || EMAIL.test(joined)) {
    return { ok: false, reason: CREAO_CONTENT_FALLBACK };
  }

  let proposedCandidateId: string | undefined;
  const warnings: string[] = [];
  if (typeof fields.proposedCandidateId === "string") {
    const idOk = idSchema.safeParse(fields.proposedCandidateId).success;
    if (!packet) {
      if (idOk) proposedCandidateId = fields.proposedCandidateId;
    } else if (idOk && packet.approvedCandidateIds.includes(fields.proposedCandidateId)) {
      proposedCandidateId = fields.proposedCandidateId;
    } else {
      warnings.push(
        `proposedCandidateId ${fields.proposedCandidateId.slice(0, 80)} is not an approved candidate.`,
      );
    }
  }
  const labeled = labelCandidateRecommendation(
    proposedCandidateId,
    packet?.approvedCandidateIds ?? [],
  );

  const analysis = [
    `Failure: ${fields.failureCause}`,
    `Comparison: ${fields.comparison}`,
    `Proposal: ${fields.proposal}`,
    `Next question: ${fields.nextQuestion}`,
  ]
    .join(" ")
    .slice(0, 2_000);

  return {
    ok: true,
    proposal: {
      failureCause: clipField(fields.failureCause),
      comparison: clipField(fields.comparison),
      proposal: clipField(fields.proposal),
      evidence: fields.evidence.map((item) => clipField(item)).filter((item) => item.length > 0),
      nextQuestion: clipField(fields.nextQuestion),
      ...(proposedCandidateId ? { proposedCandidateId } : {}),
      ...(labeled.recommendedCandidateId && labeled.recommendationSource
        ? {
            recommendedCandidateId: labeled.recommendedCandidateId,
            recommendationSource: labeled.recommendationSource,
          }
        : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
      analysis,
    },
  };
}

/**
 * @param value - One proposal string.
 * @returns At most 2,000 characters. Convex stores the same cap.
 * Side effects: none.
 */
function clipField(value: string): string {
  return value.trim().slice(0, 2_000);
}

/**
 * @param candidate - An artifact object or a `result.text` string.
 * @param packet - Incident used to accept `proposedCandidateId`, or null.
 * @returns The proposal, or a content failure.
 * Side effects: none.
 */
function candidateFrom(
  candidate: unknown,
  packet: CreaoIncidentPacket | null,
): { ok: true; proposal: RecoveryProposal } | { ok: false; reason: string } {
  for (const value of expandProposalValues(candidate)) {
    const parsed = acceptProposal(value, packet);
    if (parsed.ok) return parsed;
  }
  return { ok: false, reason: CREAO_CONTENT_FALLBACK };
}

const NEST_KEYS = ["response", "result", "output"] as const;

/**
 * @param candidate - Artifact JSON or result text.
 * @returns Objects to try against the strict schema, outer value first, then
 *   `response`, `result`, and `output`. Code fences are unwrapped. The raw text is not included.
 * Side effects: none.
 */
function expandProposalValues(candidate: unknown): unknown[] {
  const values: unknown[] = [];
  const seen = new Set<unknown>();
  const visit = (value: unknown, depth: number): void => {
    if (value === null || value === undefined || depth > 4) return;
    if (typeof value === "string") {
      if (seen.has(value)) return;
      seen.add(value);
      const fenced = fenceBodies(value);
      const slices = fenced.length > 0 ? fenced : [value];
      for (const slice of slices) {
        const parsed = parseJson(slice.trim()) ?? firstJsonObject(slice);
        if (parsed !== undefined) visit(parsed, depth + 1);
      }
      return;
    }
    if (typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);
    values.push(value);
    const record = value as Record<string, unknown>;
    for (const key of NEST_KEYS) {
      if (key in record) visit(record[key], depth + 1);
    }
  };
  visit(candidate, 0);
  return values;
}

/**
 * @param text - Text that may contain markdown JSON fences.
 * @returns The inner bodies, in order. Empty when there is no fence.
 * Side effects: none.
 */
function fenceBodies(text: string): string[] {
  const bodies: string[] = [];
  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const body = match[1]?.trim();
    if (body) bodies.push(body);
  }
  return bodies;
}

/**
 * @param chatText - Prose from `result.chatText`.
 * @returns The first fenced or bare JSON object, if one parses. The prose itself is not returned.
 * Side effects: none.
 */
function chatJsonValues(chatText: string | undefined): unknown[] {
  if (!chatText) return [];
  const fenced = fenceBodies(chatText)
    .map((body) => parseJson(body) ?? firstJsonObject(body))
    .filter((value) => value !== undefined);
  if (fenced.length > 0) return fenced;
  const bare = firstJsonObject(chatText);
  return bare === undefined ? [] : [bare];
}

/**
 * @param text - A slice that might be JSON.
 * @returns The parsed value, or undefined when it is not JSON.
 * Side effects: none.
 */
function parseJson(text: string): unknown | undefined {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * @param text - Prose that may contain one JSON object.
 * @returns The first balanced `{...}` value that parses, or undefined.
 * Side effects: none.
 */
function firstJsonObject(text: string): unknown | undefined {
  for (let start = text.indexOf("{"); start >= 0; start = text.indexOf("{", start + 1)) {
    const slice = balancedObject(text, start);
    if (!slice) continue;
    const parsed = parseJson(slice);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

/**
 * @param text - Source text.
 * @param start - Index of an opening `{`.
 * @returns The balanced object slice, or null when the braces do not close.
 * Side effects: none.
 */
function balancedObject(text: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (char === "\\") {
        escape = true;
        continue;
      }
      if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}
