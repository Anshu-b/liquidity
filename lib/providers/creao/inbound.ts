/**
 * @module
 * Zod shapes for CREAO `/v2` JSON that the public docs describe.
 *
 * `GET /v2/me` returns `projectId` and `keyId`. A create call returns 202 with
 * `run_id`. The run object is snake_case. The webhook example uses `result.text`.
 * Camel-case aliases are accepted because the webhook payload uses them, and
 * that casing on `GET /v2/runs/{run_id}` was not confirmed with a live call.
 */
import { z } from "zod";

/** Identity probe documented on the quickstart page. */
export const creaoMeSchema = z
  .object({
    projectId: z.string().min(1),
    keyId: z.string().min(1),
  })
  .passthrough();

/** See `creaoMeSchema`. */
export type CreaoMe = z.infer<typeof creaoMeSchema>;

const creaoStatusSchema = z.enum(["pending", "running", "completed", "failed", "cancelled"]);

/** One run object from `POST /v2/runs` or `GET /v2/runs/{run_id}`. */
export const creaoRunObjectSchema = z
  .object({
    run_id: z.string().min(1).optional(),
    runId: z.string().min(1).optional(),
    status: creaoStatusSchema,
    result: z
      .object({
        text: z.string().optional(),
        chatText: z.string().optional(),
      })
      .passthrough()
      .optional(),
    error: z
      .object({
        code: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough()
  .superRefine((value, context) => {
    if (!value.run_id && !value.runId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "CREAO run id is missing",
        path: ["run_id"],
      });
    }
  });

/** See `creaoRunObjectSchema`. */
export type CreaoRunObject = z.infer<typeof creaoRunObjectSchema>;

/**
 * @param run - Parsed run object.
 * @returns The provider run id.
 * Side effects: none.
 */
export function creaoRunId(run: CreaoRunObject): string {
  return run.run_id ?? run.runId ?? "";
}

/**
 * @param run - Parsed run object.
 * @returns The analyst text, when the provider included it. Error prose is not copied.
 * Side effects: none.
 */
export function creaoResultText(run: CreaoRunObject): string | undefined {
  const text = run.result?.text?.trim() || run.result?.chatText?.trim();
  return text ? text : undefined;
}
