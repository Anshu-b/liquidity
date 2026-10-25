/**
 * @module
 * Zod shapes for the CREAO app API at `agent.creao.ai`.
 *
 * `GET /runs` returns `{ runs, limit, offset }`. `POST /runs` returns 202
 * `{ id, status, appId, appName }`. A pending poll returns `result: null`.
 * A finished run puts the six-key proposal in a JSON artifact. The file name
 * is often `investigation.json` or `liquidity_recovery_*.json`, not only
 * `liquidity-recovery-<workItemId>.json`. `result.text` is run metadata and
 * may contain an operator email, so it is not stored. It is parsed only for
 * a six-field object.
 * `result.chatText` is prose. A legacy `result.text` of `{"response":"..."}`
 * is still accepted.
 */
import { z } from "zod";

/** `GET /runs` health body. An empty `runs` array still proves the key. */
export const creaoRunsListSchema = z
  .object({
    runs: z.array(z.unknown()),
    limit: z.number().finite(),
    offset: z.number().finite(),
  })
  .passthrough();

/** See `creaoRunsListSchema`. */
export type CreaoRunsList = z.infer<typeof creaoRunsListSchema>;

const creaoStatusSchema = z.enum(["pending", "running", "completed", "failed", "cancelled"]);

/** One file attached to a finished run. `url` is on the CREAO origin, not S3. */
export const creaoArtifactSchema = z
  .object({
    id: z.string().min(1),
    url: z.string().url(),
    type: z.string().optional(),
    title: z.string().optional(),
  })
  .passthrough();

/** See `creaoArtifactSchema`. */
export type CreaoArtifact = z.infer<typeof creaoArtifactSchema>;

/** One run from `POST /runs` or `GET /runs/{id}`. The id field is `id`, not `run_id`. */
export const creaoRunObjectSchema = z
  .object({
    id: z.string().min(1),
    status: creaoStatusSchema,
    appId: z.string().min(1).optional(),
    appName: z.string().min(1).optional(),
    threadId: z.string().min(1).optional(),
    result: z
      .object({
        text: z.string().optional(),
        chatText: z.string().optional(),
        artifacts: z.array(creaoArtifactSchema).optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    errorCode: z.string().nullable().optional(),
    startedAt: z.string().nullable().optional(),
    completedAt: z.string().nullable().optional(),
    createdAt: z.string().nullable().optional(),
  })
  .passthrough();

/** See `creaoRunObjectSchema`. */
export type CreaoRunObject = z.infer<typeof creaoRunObjectSchema>;

/**
 * @param run - Parsed run object.
 * @returns The provider run id (`id`).
 * Side effects: none.
 */
export function creaoRunId(run: CreaoRunObject): string {
  return run.id;
}

/**
 * Orders JSON artifacts for a completed Recovery Investigator run.
 *
 * Every JSON artifact is a candidate. The content type or a `.json` extension
 * decides that. The id and title only sort the list: case-insensitive, with
 * hyphen, underscore, and space treated as the same character. `liquidity`,
 * `recovery`, `investigat`, and `workItemId` sort earlier. Callers download
 * from the front of the list and stop at the first body that validates.
 *
 * @param artifacts - `result.artifacts`. Absent on a pending run.
 * @param workItemId - Incident id, when this process still has the packet.
 *   Omitted when the rank cannot prefer that token.
 * @returns Download URLs, best name first. An empty array means there is no JSON artifact yet.
 * Side effects: none. The URLs are not fetched here.
 */
export function recoveryArtifactUrls(
  artifacts: readonly CreaoArtifact[] | undefined,
  workItemId?: string,
): string[] {
  if (!artifacts) return [];
  const workToken = normalizeLabel(workItemId);
  return artifacts
    .map((artifact, index) => ({ artifact, index, score: artifactScore(artifact, workToken) }))
    .filter((row) => isJsonArtifact(row.artifact))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((row) => row.artifact.url);
}

/**
 * @param artifact - One `result.artifacts` entry.
 * @returns True when the content type or the file name says JSON.
 * Side effects: none.
 */
function isJsonArtifact(artifact: CreaoArtifact): boolean {
  const type = artifact.type?.toLowerCase() ?? "";
  if (type.includes("json")) return true;
  return hasJsonExtension(artifact.id) || hasJsonExtension(artifact.title);
}

/**
 * @param value - Artifact id or title.
 * @returns True when the path, ignoring a query string, ends in `.json`.
 * Side effects: none.
 */
function hasJsonExtension(value: string | undefined): boolean {
  if (!value) return false;
  const path = value.toLowerCase().split(/[?#]/)[0] ?? "";
  return path.endsWith(".json");
}

/**
 * @param artifact - JSON artifact.
 * @param workToken - Normalized work item id. Empty when the caller has no packet.
 * @returns A higher score sorts first. Zero is still downloaded after named files.
 * Side effects: none.
 */
function artifactScore(artifact: CreaoArtifact, workToken: string): number {
  const label = normalizeLabel(`${artifact.id} ${artifact.title ?? ""}`);
  let score = 0;
  if (label.includes("liquidity")) score += 4;
  if (label.includes("recovery")) score += 4;
  if (label.includes("investigat")) score += 2;
  if (workToken.length > 0 && label.includes(workToken)) score += 8;
  return score;
}

/**
 * @param value - Name, title, or work item id.
 * @returns Lowercase text with hyphen, underscore, and space removed.
 * Side effects: none.
 */
function normalizeLabel(value: string | undefined): string {
  return (value ?? "").toLowerCase().replace(/[-_\s]+/g, "");
}
