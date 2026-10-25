/**
 * @module
 * Zod shapes for the CREAO app API at `agent.creao.ai`.
 *
 * `GET /runs` returns `{ runs, limit, offset }`. `POST /runs` returns 202
 * `{ id, status, appId, appName }`. A pending poll returns `result: null`.
 * A finished run puts the six-key proposal in a JSON artifact named
 * `liquidity-recovery-<workItemId>.json`. `result.text` is run metadata and
 * may contain an operator email, so it is not the proposal and is not stored.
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

const RECOVERY_ARTIFACT = /liquidity-recovery|liquidity recovery output/i;

/**
 * Picks the Recovery Investigator JSON artifact.
 *
 * @param artifacts - `result.artifacts`. Absent on a pending run.
 * @returns Download URLs whose type is JSON and whose id or title names the recovery file.
 *   An empty array means there is nothing to download.
 * Side effects: none. The URLs are not fetched here.
 */
export function recoveryArtifactUrls(artifacts: readonly CreaoArtifact[] | undefined): string[] {
  if (!artifacts) return [];
  return artifacts
    .filter((artifact) => {
      const type = artifact.type?.toLowerCase() ?? "";
      const json = type.length === 0 || type.includes("json");
      const label = `${artifact.id} ${artifact.title ?? ""}`;
      return json && RECOVERY_ARTIFACT.test(label);
    })
    .map((artifact) => artifact.url);
}
