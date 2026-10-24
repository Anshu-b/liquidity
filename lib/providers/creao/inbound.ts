/**
 * @module
 * Zod shapes for the CREAO app API at `agent.creao.ai`.
 *
 * Confirmed with a live `capi_` key on 2026-10-24: `GET /runs` returns
 * `{ runs, limit, offset }`, `POST /runs` returns 202 `{ id, status, appId, appName }`,
 * and a finished run uses `result.text` as a JSON string `{"response":"..."}`.
 * `result.chatText` is plain text and is not the contract document.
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
      })
      .passthrough()
      .optional(),
    errorCode: z.string().nullable().optional(),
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
